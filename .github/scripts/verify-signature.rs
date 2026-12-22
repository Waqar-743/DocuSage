//! Built against the same minisign-verify dependency as the Tauri updater.
use minisign_verify::{PublicKey, Signature};
use std::{env, fs};

fn main() {
    let args: Vec<_> = env::args().collect();
    let key = PublicKey::decode(&fs::read_to_string(&args[1]).unwrap()).unwrap();
    let signature = Signature::decode(&fs::read_to_string(&args[2]).unwrap()).unwrap();
    let mut verifier = key.verify_stream(&signature).unwrap();
    let mut input = fs::File::open(&args[3]).unwrap();
    let mut bytes = [0; 65536];
    loop {
        use std::io::Read;
        let n = input.read(&mut bytes).unwrap();
        if n == 0 { break; }
        verifier.update(&bytes[..n]);
    }
    verifier.finalize().unwrap();
    let mut versions = signature.trusted_comment().split('\t').filter_map(|s|s.strip_prefix("version:"));
    assert_eq!(versions.next(), Some(args[4].as_str()), "Missing or mismatched signed version");
    assert_eq!(versions.next(), None);
}
