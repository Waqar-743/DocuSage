fn main() {
    // llama-cpp-sys 0.1.159 discovers lib*.a, but MinGW produces unprefixed
    // ggml archives. Resolve their circular references together after llama.
    if std::env::var("TARGET").is_ok_and(|t| t.ends_with("-windows-gnu")) {
        // Desktop only uses the rlib. With no exported entry points, GNU ld
        // otherwise tries to export every symbol from the full static runtime.
        println!("cargo:rustc-cdylib-link-arg=-Wl,--exclude-all-symbols");
        println!("cargo:rustc-link-arg=-Wl,--start-group,-l:ggml.a,-l:ggml-cpu.a,-l:ggml-base.a,-lstdc++,-lgomp,-lmingwex,-lucrt,-lkernel32,-ladvapi32,-lws2_32,-lmsvcrt,--end-group");
    }
    tauri_build::build();
    if std::env::var("TARGET").is_ok_and(|t| t.ends_with("-windows-gnu")) {
        // The import of TaskDialogIndirect requires Common Controls v6. GNU ld
        // can otherwise discard Tauri's resource object from the test executable.
        let out = std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap());
        println!("cargo:rustc-link-arg={}",out.join("libresource.a").display());
    }
}
