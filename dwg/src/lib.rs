//! DWG <-> DXF conversion. The browser calls `convert` through a plain C interface, so no glue code is needed.
use acadrust::types::DxfVersion;
use acadrust::{DwgReader, DwgWriter, DxfReader, DxfWriter};
use std::io::Cursor;

pub fn dwg_to_dxf(data: Vec<u8>) -> Result<Vec<u8>, String> {
    let doc = DwgReader::from_stream(Cursor::new(data)).read().map_err(|e| e.to_string())?;
    // R2018 text is always UTF-8, so nothing depends on the code page of the original drawing
    DxfWriter::new(&doc).with_version(DxfVersion::AC1032).write_to_vec().map_err(|e| e.to_string())
}

pub fn dxf_to_dwg(data: Vec<u8>) -> Result<Vec<u8>, String> {
    let doc = DxfReader::from_reader(Cursor::new(data)).and_then(|r| r.read()).map_err(|e| e.to_string())?;
    DwgWriter::write_to_vec(&doc).map_err(|e| e.to_string())
}

/// Reserves `len` bytes for the caller to fill; `convert` takes them back.
#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()) as *mut u8
}

/// Releases a result of `convert`, `len` being its data length without the 8 byte head.
///
/// # Safety
/// `ptr` must come from `convert` and be released once.
#[no_mangle]
pub unsafe extern "C" fn release(ptr: *mut u8, len: usize) {
    drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len + 8)));
}

/// Converts the bytes at `ptr`: `to_dwg` 0 reads DWG and gives DXF, 1 reads DXF and gives DWG.
/// Answers with [ok: u32][length: u32][data], where data is the error text if ok is 0.
///
/// # Safety
/// `ptr` must come from `alloc(len)`; it is released here.
#[no_mangle]
pub unsafe extern "C" fn convert(ptr: *mut u8, len: usize, to_dwg: u32) -> *mut u8 {
    let data = Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)).into_vec();
    let res = if to_dwg == 1 { dxf_to_dwg(data) } else { dwg_to_dxf(data) };
    let (ok, body) = match res { Ok(b) => (1u32, b), Err(e) => (0u32, e.into_bytes()) };
    let mut out = Vec::with_capacity(body.len() + 8);
    out.extend_from_slice(&ok.to_le_bytes());
    out.extend_from_slice(&(body.len() as u32).to_le_bytes());
    out.extend_from_slice(&body);
    Box::into_raw(out.into_boxed_slice()) as *mut u8
}
