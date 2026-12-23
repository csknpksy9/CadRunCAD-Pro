//! dwgconv in.dwg out.dxf | dwgconv in.dxf out.dwg
use kadrancad_dwg::{dwg_to_dxf, dxf_to_dwg};

fn main() {
    let a: Vec<String> = std::env::args().collect();
    if a.len() != 3 { eprintln!("dwgconv <in.dwg|in.dxf> <out.dxf|out.dwg>"); std::process::exit(2); }
    let run = || -> Result<(), String> {
        let data = std::fs::read(&a[1]).map_err(|e| e.to_string())?;
        let out = if a[1].to_lowercase().ends_with(".dwg") { dwg_to_dxf(data)? } else { dxf_to_dwg(data)? };
        std::fs::write(&a[2], out).map_err(|e| e.to_string())
    };
    if let Err(e) = run() { eprintln!("{e}"); std::process::exit(1); }
}
