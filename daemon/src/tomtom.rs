//! The user's TomTom API key: a plain text file in the data dir (`tomtom.key`), so it can also
//! be copied there over SSH or from a USB stick.

use std::path::Path;

/// TomTom keys are letters and digits. Anything else is refused, so a bad key can't inject
/// extra parameters into the URLs it is pasted into.
pub fn valid(key: &str) -> bool {
    (16..=64).contains(&key.len()) && key.bytes().all(|b| b.is_ascii_alphanumeric())
}

/// The saved key, or `None` when missing or malformed.
pub fn load(path: &Path) -> Option<String> {
    let key = std::fs::read_to_string(path).ok()?.trim().to_string();
    valid(&key).then_some(key)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keys() {
        assert!(valid("AbCdEf0123456789AbCdEf0123456789"));
        assert!(!valid("short"));
        assert!(!valid("AbCdEf0123456789&apiVersion=999"));
        assert!(!valid(""));

        let path = std::env::temp_dir().join(format!("pilota-key-{}", std::process::id()));
        std::fs::write(&path, "  AbCdEf0123456789AbCdEf0123456789\n").unwrap();
        assert_eq!(load(&path).as_deref(), Some("AbCdEf0123456789AbCdEf0123456789"));
        std::fs::write(&path, "not a key!").unwrap();
        assert_eq!(load(&path), None);
        std::fs::remove_file(&path).unwrap();
    }
}
