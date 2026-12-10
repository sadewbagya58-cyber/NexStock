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
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let ps_script = r#"
$ErrorActionPreference = 'SilentlyContinue'
$results = New-Object System.Collections.Generic.List[object]

# 1. Present USB HID / Keyboard-Wedge devices
$hidDevs = Get-PnpDevice -Class Keyboard,HIDClass | Where-Object { $_.InstanceId -match '^(USB|HID\\VID_)' } | Select-Object -First 25
foreach ($d in $hidDevs) {
  $isOk = ($d.Status -eq 'OK' -and $d.Present -eq $true)
  $results.Add([pscustomobject]@{
    id = [string]$d.InstanceId
    name = [string](if ($d.FriendlyName) { $d.FriendlyName } else { $d.Name })
    connectionType = 'USB_HID'
    status = $(if ($isOk) { 'CONNECTED' } else { 'DISCONNECTED' })
    manufacturer = [string]$d.Manufacturer
    portName = $null
    detail = "Windows HID/USB Status: $($d.Status)"
  })
}

# 2. Paired / Active Bluetooth HID or SPP devices
$btDevs = Get-PnpDevice -Class Bluetooth | Where-Object { $_.InstanceId -match '^BTHENUM\\' } | Select-Object -First 25
foreach ($d in $btDevs) {
  $isOk = ($d.Status -eq 'OK' -and $d.Present -eq $true)
  $results.Add([pscustomobject]@{
    id = [string]$d.InstanceId
    name = [string](if ($d.FriendlyName) { $d.FriendlyName } else { $d.Name })
    connectionType = 'BLUETOOTH'
    status = $(if ($isOk) { 'CONNECTED' } else { 'DISCONNECTED' })
    manufacturer = [string]$d.Manufacturer
    portName = $null
    detail = $(if ($isOk) { 'Paired & active via Windows Bluetooth' } else { 'Paired in Windows Bluetooth (currently sleeping/disconnected)' })
  })
}

# 3. Serial / COM Ports
$ports = [System.IO.Ports.SerialPort]::GetPortNames() | Sort-Object
$pnpPorts = Get-PnpDevice -Class Ports | Where-Object { $_.Present -eq $true }
foreach ($p in $ports) {
  $matchPnp = $pnpPorts | Where-Object { $_.FriendlyName -match "\b$p\b" } | Select-Object -First 1
  $friendly = if ($matchPnp -and $matchPnp.FriendlyName) { [string]$matchPnp.FriendlyName } else { "Serial Port ($p)" }
  $results.Add([pscustomobject]@{
    id = "SERIAL::$p"
    name = $friendly
    connectionType = 'SERIAL'
    status = 'DISCONNECTED'
    manufacturer = if ($matchPnp) { [string]$matchPnp.Manufacturer } else { 'Windows Serial' }
    portName = [string]$p
    detail = 'Ready to test or open connection'
  })
}

$results | ConvertTo-Json -Compress -Depth 3
"#;

    let output = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", ps_script])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Failed to query Windows PnP/Serial subsystem: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("Windows device query failed: {}", stderr.trim()));
    }
    let stdout = String::from_utf8_lossy(&output.stdout);
    Ok(parse_discovered_devices_json(&stdout))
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
}
