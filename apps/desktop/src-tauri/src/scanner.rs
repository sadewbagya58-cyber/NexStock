use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredScannerDevice {
    pub id: String,
    pub name: String,
    pub connection_type: String, // "USB_HID" | "BLUETOOTH" | "SERIAL"
    pub status: String,          // "CONNECTED" | "DISCONNECTED" | "UNAVAILABLE"
    pub manufacturer: Option<String>,
    pub port_name: Option<String>,
    pub detail: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SerialProbeRequest {
    pub port_name: String,
    pub baud_rate: Option<u32>,
    pub action: Option<String>, // "connect" | "test" | "disconnect"
}

pub fn validate_com_port_name(raw: &str) -> Result<String, String> {
    let clean = raw.trim().to_ascii_uppercase();
    if !clean.starts_with("COM") {
        return Err("Serial port must be a valid Windows COM port (e.g. COM3).".to_string());
    }
    let digits = &clean[3..];
    if digits.is_empty() || digits.len() > 3 || !digits.chars().all(|c| c.is_ascii_digit()) {
        return Err("Invalid COM port number format.".to_string());
    }
    let num: u32 = digits
        .parse()
        .map_err(|_| "Invalid COM port number.".to_string())?;
    if num == 0 || num > 256 {
        return Err("COM port number out of valid range (COM1-COM256).".to_string());
    }
    Ok(clean)
}

pub fn validate_baud_rate(rate: Option<u32>) -> Result<u32, String> {
    let val = rate.unwrap_or(9600);
    match val {
        4800 | 9600 | 19200 | 38400 | 57600 | 115200 => Ok(val),
        _ => Err(format!(
            "Unsupported baud rate {val}. Allowed: 4800, 9600, 19200, 38400, 57600, 115200."
        )),
    }
}

#[cfg_attr(target_os = "windows", allow(dead_code))]
pub fn parse_discovered_devices_json(raw_json: &str) -> Vec<DiscoveredScannerDevice> {
    let trimmed = raw_json.trim();
    if trimmed.is_empty() {
        return Vec::new();
    }
    let Ok(parsed) = serde_json::from_str::<Value>(trimmed) else {
        return Vec::new();
    };
    let items: Vec<Value> = match parsed {
        Value::Array(arr) => arr,
        Value::Object(_) => vec![parsed],
        _ => return Vec::new(),
    };

    let mut out = Vec::new();
    for item in items {
        let Some(obj) = item.as_object() else {
            continue;
        };
        let id = obj
            .get("id")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let name = obj
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("Unknown Device")
            .trim()
            .to_string();
        let conn = obj
            .get("connectionType")
            .and_then(|v| v.as_str())
            .unwrap_or("USB_HID")
            .trim()
            .to_string();
        let status = obj
            .get("status")
            .and_then(|v| v.as_str())
            .unwrap_or("DISCONNECTED")
            .trim()
            .to_string();
        let manufacturer = obj
            .get("manufacturer")
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        let port_name = obj
            .get("portName")
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        let detail = obj
            .get("detail")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();

        if id.is_empty() {
            continue;
        }
        out.push(DiscoveredScannerDevice {
            id,
            name,
            connection_type: conn,
            status,
            manufacturer,
            port_name,
            detail,
        });
    }
    out
}

#[cfg(target_os = "windows")]
fn run_windows_device_discovery() -> Result<Vec<DiscoveredScannerDevice>, String> {
    use std::collections::{BTreeMap, HashSet};
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;

    const INVALID_HANDLE: isize = -1;
    const DIGCF_PRESENT: u32 = 0x0000_0002;
    const SPDRP_DEVICEDESC: u32 = 0x0000_0000;
    const SPDRP_MFG: u32 = 0x0000_000B;
    const SPDRP_FRIENDLYNAME: u32 = 0x0000_000C;

    // Standard Windows Setup Class GUIDs (little-endian Data1/Data2/Data3, big-endian Data4)
    const GUID_DEVCLASS_KEYBOARD: [u8; 16] = [
        0x6b, 0xe9, 0x36, 0x4d, 0x25, 0xe3, 0xce, 0x11, 0xbf, 0xc1, 0x08, 0x00, 0x2b, 0xe1, 0x03, 0x18,
    ];
    const GUID_DEVCLASS_HIDCLASS: [u8; 16] = [
        0xa0, 0x17, 0x5a, 0x74, 0xd3, 0x74, 0xd0, 0x11, 0xb6, 0xfe, 0x00, 0xa0, 0xc9, 0x0f, 0x57, 0xda,
    ];
    const GUID_DEVCLASS_BLUETOOTH: [u8; 16] = [
        0x6c, 0xf0, 0xcb, 0xe0, 0x8b, 0xcd, 0x47, 0x46, 0xbb, 0x8a, 0x26, 0x3b, 0x43, 0xf0, 0xf9, 0x74,
    ];
    const GUID_DEVCLASS_PORTS: [u8; 16] = [
        0x78, 0xe9, 0x36, 0x4d, 0x25, 0xe3, 0xce, 0x11, 0xbf, 0xc1, 0x08, 0x00, 0x2b, 0xe1, 0x03, 0x18,
    ];

    const HKEY_LOCAL_MACHINE: usize = 0x8000_0002;
    const KEY_READ: u32 = 0x0002_0019;
    const ERROR_SUCCESS: i32 = 0;

    #[repr(C)]
    struct SpDevinfoData {
        cb_size: u32,
        class_guid: [u8; 16],
        dev_inst: u32,
        reserved: usize,
    }

    #[link(name = "setupapi")]
    extern "system" {
        fn SetupDiGetClassDevsW(
            class_guid: *const u8,
            enumerator: *const u16,
            hwnd_parent: usize,
            flags: u32,
        ) -> isize;
        fn SetupDiEnumDeviceInfo(
            device_info_set: isize,
            member_index: u32,
            device_info_data: *mut SpDevinfoData,
        ) -> i32;
        fn SetupDiGetDeviceInstanceIdW(
            device_info_set: isize,
            device_info_data: *const SpDevinfoData,
            device_instance_id: *mut u16,
            device_instance_id_size: u32,
            required_size: *mut u32,
        ) -> i32;
        fn SetupDiGetDeviceRegistryPropertyW(
            device_info_set: isize,
            device_info_data: *const SpDevinfoData,
            property: u32,
            property_reg_data_type: *mut u32,
            property_buffer: *mut u8,
            property_buffer_size: u32,
            required_size: *mut u32,
        ) -> i32;
        fn SetupDiDestroyDeviceInfoList(device_info_set: isize) -> i32;
    }

    #[link(name = "advapi32")]
    extern "system" {
        fn RegOpenKeyExW(
            h_key: usize,
            lp_sub_key: *const u16,
            ul_options: u32,
            sam_desired: u32,
            phk_result: *mut usize,
        ) -> i32;
        fn RegEnumValueW(
            h_key: usize,
            dw_index: u32,
            lp_value_name: *mut u16,
            lpcch_value_name: *mut u32,
            lp_reserved: *const u32,
            lp_type: *mut u32,
            lp_data: *mut u8,
            lpcb_data: *mut u32,
        ) -> i32;
        fn RegCloseKey(h_key: usize) -> i32;
    }

    fn utf16_z(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn decode_utf16_slice(buf: &[u16]) -> String {
        let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        OsString::from_wide(&buf[..end]).to_string_lossy().trim().to_string()
    }

    fn read_dev_prop(dev_set: isize, dev_info: &SpDevinfoData, prop: u32) -> Option<String> {
        let mut buf = [0u16; 512];
        let mut reg_type: u32 = 0;
        let mut req_bytes: u32 = 0;
        let ok = unsafe {
            SetupDiGetDeviceRegistryPropertyW(
                dev_set,
                dev_info as *const SpDevinfoData,
                prop,
                &mut reg_type,
                buf.as_mut_ptr() as *mut u8,
                (buf.len() * 2) as u32,
                &mut req_bytes,
            )
        };
        if ok == 0 {
            return None;
        }
        let words = ((req_bytes as usize) / 2).min(buf.len());
        let text = decode_utf16_slice(&buf[..words]);
        if text.is_empty() {
            None
        } else {
            Some(text)
        }
    }

    fn enum_serial_comm_ports() -> Vec<String> {
        let sub_key = utf16_z("HARDWARE\\DEVICEMAP\\SERIALCOMM");
        let mut h_key: usize = 0;
        let rc = unsafe {
            RegOpenKeyExW(
                HKEY_LOCAL_MACHINE,
                sub_key.as_ptr(),
                0,
                KEY_READ,
                &mut h_key,
            )
        };
        if rc != ERROR_SUCCESS || h_key == 0 {
            return Vec::new();
        }
        let mut ports = Vec::new();
        let mut index: u32 = 0;
        loop {
            let mut val_name = [0u16; 256];
            let mut val_name_len = val_name.len() as u32;
            let mut data_buf = [0u16; 256];
            let mut data_bytes = (data_buf.len() * 2) as u32;
            let mut val_type: u32 = 0;
            let step = unsafe {
                RegEnumValueW(
                    h_key,
                    index,
                    val_name.as_mut_ptr(),
                    &mut val_name_len,
                    std::ptr::null(),
                    &mut val_type,
                    data_buf.as_mut_ptr() as *mut u8,
                    &mut data_bytes,
                )
            };
            if step != ERROR_SUCCESS {
                break;
            }
            let words = ((data_bytes as usize) / 2).min(data_buf.len());
            let port_name = decode_utf16_slice(&data_buf[..words]);
            if !port_name.is_empty() {
                ports.push(port_name);
            }
            index += 1;
        }
        unsafe {
            RegCloseKey(h_key);
        }
        ports.sort();
        ports.dedup();
        ports
    }

    struct RawPnpEntry {
        instance_id: String,
        name: String,
        manufacturer: Option<String>,
    }

    fn enum_setup_class(
        class_guid: &[u8; 16],
        enumerator: Option<&str>,
        flags: u32,
    ) -> Vec<RawPnpEntry> {
        let enum_w = enumerator.map(utf16_z);
        let enum_ptr = enum_w.as_ref().map_or(std::ptr::null(), |v| v.as_ptr());
        let dev_set = unsafe { SetupDiGetClassDevsW(class_guid.as_ptr(), enum_ptr, 0, flags) };
        if dev_set == INVALID_HANDLE {
            return Vec::new();
        }
        let mut out = Vec::new();
        let mut idx: u32 = 0;
        loop {
            let mut dev_info = SpDevinfoData {
                cb_size: std::mem::size_of::<SpDevinfoData>() as u32,
                class_guid: [0u8; 16],
                dev_inst: 0,
                reserved: 0,
            };
            let ok = unsafe { SetupDiEnumDeviceInfo(dev_set, idx, &mut dev_info) };
            if ok == 0 {
                break;
            }
            idx += 1;

            let mut id_buf = [0u16; 512];
            let mut req_id_chars: u32 = 0;
            let id_ok = unsafe {
                SetupDiGetDeviceInstanceIdW(
                    dev_set,
                    &dev_info,
                    id_buf.as_mut_ptr(),
                    id_buf.len() as u32,
                    &mut req_id_chars,
                )
            };
            if id_ok == 0 {
                continue;
            }
            let instance_id = decode_utf16_slice(&id_buf);
            let friendly = read_dev_prop(dev_set, &dev_info, SPDRP_FRIENDLYNAME);
            let desc = read_dev_prop(dev_set, &dev_info, SPDRP_DEVICEDESC);
            let name = friendly.or(desc).unwrap_or_else(|| instance_id.clone());
            let manufacturer = read_dev_prop(dev_set, &dev_info, SPDRP_MFG);
            out.push(RawPnpEntry {
                instance_id,
                name,
                manufacturer,
            });
        }
        unsafe {
            SetupDiDestroyDeviceInfoList(dev_set);
        }
        out
    }

    let mut hid_devices = Vec::new();
    for guid in [&GUID_DEVCLASS_KEYBOARD, &GUID_DEVCLASS_HIDCLASS] {
        for entry in enum_setup_class(guid, None, DIGCF_PRESENT) {
            if hid_devices.len() >= 25 {
                break;
            }
            let upper_id = entry.instance_id.to_ascii_uppercase();
            if upper_id.starts_with("USB\\") || upper_id.starts_with("HID\\VID_") {
                hid_devices.push(DiscoveredScannerDevice {
                    id: entry.instance_id,
                    name: entry.name,
                    connection_type: "USB_HID".to_string(),
                    status: "CONNECTED".to_string(),
                    manufacturer: entry.manufacturer,
                    port_name: None,
                    detail: "Windows HID/USB Status: OK".to_string(),
                });
            }
        }
    }

    let present_bt: HashSet<String> = enum_setup_class(&GUID_DEVCLASS_BLUETOOTH, Some("BTHENUM"), DIGCF_PRESENT)
        .into_iter()
        .map(|e| e.instance_id.to_ascii_uppercase())
        .collect();

    let mut bt_by_id: BTreeMap<String, DiscoveredScannerDevice> = BTreeMap::new();
    for entry in enum_setup_class(&GUID_DEVCLASS_BLUETOOTH, Some("BTHENUM"), 0) {
        if bt_by_id.len() >= 25 {
            break;
        }
        let upper_id = entry.instance_id.to_ascii_uppercase();
        if !upper_id.starts_with("BTHENUM\\") {
            continue;
        }
        let is_ok = present_bt.contains(&upper_id);
        bt_by_id.insert(
            upper_id,
            DiscoveredScannerDevice {
                id: entry.instance_id,
                name: entry.name,
                connection_type: "BLUETOOTH".to_string(),
                status: if is_ok { "CONNECTED" } else { "DISCONNECTED" }.to_string(),
                manufacturer: entry.manufacturer,
                port_name: None,
                detail: if is_ok {
                    "Paired & active via Windows Bluetooth"
                } else {
                    "Paired in Windows Bluetooth (currently sleeping/disconnected)"
                }
                .to_string(),
            },
        );
    }

    let port_meta: Vec<(String, Option<String>)> = enum_setup_class(&GUID_DEVCLASS_PORTS, None, DIGCF_PRESENT)
        .into_iter()
        .map(|e| (e.name, e.manufacturer))
        .collect();

    let mut devices = hid_devices;
    devices.extend(bt_by_id.into_values());

    for port in enum_serial_comm_ports() {
        let port_token = format!("({port})");
        let matched = port_meta
            .iter()
            .find(|(fname, _)| fname.contains(&port_token) || fname == &port);
        devices.push(DiscoveredScannerDevice {
            id: format!("SERIAL::{port}"),
            name: matched
                .map(|(fname, _)| fname.clone())
                .unwrap_or_else(|| format!("Serial Port ({port})")),
            connection_type: "SERIAL".to_string(),
            status: "DISCONNECTED".to_string(),
            manufacturer: matched
                .and_then(|(_, m)| m.clone())
                .or_else(|| Some("Windows Serial".to_string())),
            port_name: Some(port),
            detail: "Ready to test or open connection".to_string(),
        });
    }

    Ok(devices)
}

#[cfg(not(target_os = "windows"))]
fn run_windows_device_discovery() -> Result<Vec<DiscoveredScannerDevice>, String> {
    Ok(Vec::new())
}

#[cfg(target_os = "windows")]
fn run_windows_serial_probe(port_name: &str, baud_rate: u32) -> Result<Value, String> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    // port_name and baud_rate are strictly pre-validated (`^COM\d{1,3}$` and fixed integer allowlist)
    let ps_script = format!(
        r#"
$ErrorActionPreference = 'Stop'
$sp = $null
try {{
  $sp = New-Object System.IO.Ports.SerialPort '{port_name}', {baud_rate}, 'None', 8, 'One'
  $sp.ReadTimeout = 350
  $sp.WriteTimeout = 350
  $sp.Open()
  $isOpen = $sp.IsOpen
  $sp.Close()
  [pscustomobject]@{{ ok = $isOpen; portName = '{port_name}'; baudRate = {baud_rate}; status = 'CONNECTED'; message = 'Opened and verified serial port cleanly.' }} | ConvertTo-Json -Compress
}} catch {{
  $msg = $_.Exception.Message
  $code = 'CONNECTION_FAILED'
  if ($msg -match 'denied|access') {{ $code = 'PERMISSION_REQUIRED' }}
  elseif ($msg -match 'does not exist|not exist|cannot find') {{ $code = 'DEVICE_UNAVAILABLE' }}
  [pscustomobject]@{{ ok = $false; portName = '{port_name}'; baudRate = {baud_rate}; status = $code; message = [string]$msg }} | ConvertTo-Json -Compress
}} finally {{
  if ($sp) {{ try {{ $sp.Dispose() }} catch {{}} }}
}}
"#
    );

    let output = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", &ps_script])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Failed to probe serial port {port_name}: {e}"))?;

    let stdout = String::from_utf8_lossy(&output.stdout);
    serde_json::from_str::<Value>(stdout.trim()).map_err(|_| {
        let stderr = String::from_utf8_lossy(&output.stderr);
        format!(
            "Unexpected serial probe output for {port_name}: {}",
            stderr.trim()
        )
    })
}

#[cfg(not(target_os = "windows"))]
fn run_windows_serial_probe(port_name: &str, baud_rate: u32) -> Result<Value, String> {
    Ok(json!({
        "ok": false,
        "portName": port_name,
        "baudRate": baud_rate,
        "status": "DEVICE_UNAVAILABLE",
        "message": "Native COM port probing is only available on Windows Desktop."
    }))
}

#[tauri::command]
pub async fn desktop_discover_scanner_devices() -> Result<Value, String> {
    let devices = tauri::async_runtime::spawn_blocking(run_windows_device_discovery)
        .await
        .map_err(|e| format!("Scanner discovery task error: {e}"))??;
    Ok(json!({
        "platform": std::env::consts::OS,
        "discoveredAt": chrono::Utc::now().to_rfc3339(),
        "devices": devices
    }))
}

#[tauri::command]
pub async fn desktop_probe_serial_scanner(req: SerialProbeRequest) -> Result<Value, String> {
    let action = req.action.as_deref().unwrap_or("connect");
    let clean_port = validate_com_port_name(&req.port_name)?;
    if action.eq_ignore_ascii_case("disconnect") {
        return Ok(json!({
            "ok": true,
            "portName": clean_port,
            "status": "DISCONNECTED",
            "message": format!("Serial port {clean_port} disconnected.")
        }));
    }
    let clean_baud = validate_baud_rate(req.baud_rate)?;
    tauri::async_runtime::spawn_blocking(move || run_windows_serial_probe(&clean_port, clean_baud))
        .await
        .map_err(|e| format!("Serial probe task error: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validate_com_port_name_accepts_valid_and_rejects_injection() {
        assert_eq!(validate_com_port_name("com3").unwrap(), "COM3");
        assert_eq!(validate_com_port_name(" COM12 ").unwrap(), "COM12");
        assert!(validate_com_port_name("COM0").is_err());
        assert!(validate_com_port_name("COM3; calc.exe").is_err());
        assert!(validate_com_port_name("/dev/ttyUSB0").is_err());
    }

    #[test]
    fn validate_baud_rate_enforces_allowlist() {
        assert_eq!(validate_baud_rate(None).unwrap(), 9600);
        assert_eq!(validate_baud_rate(Some(115200)).unwrap(), 115200);
        assert!(validate_baud_rate(Some(12345)).is_err());
    }

    #[test]
    fn parse_discovered_devices_json_handles_single_array_and_invalid() {
        let single = r#"{"id":"SERIAL::COM4","name":"Honeywell (COM4)","connectionType":"SERIAL","status":"DISCONNECTED","portName":"COM4","detail":"Ready"}"#;
        let parsed_single = parse_discovered_devices_json(single);
        assert_eq!(parsed_single.len(), 1);
        assert_eq!(parsed_single[0].port_name.as_deref(), Some("COM4"));

        let arr = r#"[{"id":"USB\\1","name":"HID Scanner","connectionType":"USB_HID","status":"CONNECTED","manufacturer":"Zebra","detail":"OK"}]"#;
        let parsed_arr = parse_discovered_devices_json(arr);
        assert_eq!(parsed_arr.len(), 1);
        assert_eq!(parsed_arr[0].status, "CONNECTED");

        assert!(parse_discovered_devices_json("").is_empty());
        assert!(parse_discovered_devices_json("{bad").is_empty());
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn windows_native_discovery_completes_fast_without_powershell() {
        let t0 = std::time::Instant::now();
        let res = run_windows_device_discovery();
        let dt_ms = t0.elapsed().as_millis();
        eprintln!("[rust-bench] windows_native_discovery_ms={dt_ms} devices={}", res.as_ref().map(|d| d.len()).unwrap_or(0));
        assert!(res.is_ok(), "Windows native discovery failed: {res:?}");
        assert!(
            dt_ms < 500,
            "Native Windows device discovery took {dt_ms}ms (expected < 500ms)"
        );
    }
}
