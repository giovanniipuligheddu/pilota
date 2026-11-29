//! Loads and saves the user's settings. Power can be cut at any moment, so a save never
//! leaves a half-written file: write a temp file, flush it to disk, then rename over the old one.

use crate::msg::Settings;
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::Path;

/// A missing or unreadable file gives the defaults rather than stopping the car's screen.
pub fn load(path: &Path) -> Settings {
    fs::read(path)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

pub fn save(path: &Path, settings: &Settings) -> io::Result<()> {
    let tmp = path.with_extension("json.tmp");
    let mut file = File::create(&tmp)?;
    file.write_all(&serde_json::to_vec_pretty(settings)?)?;
    file.sync_all()?;
    fs::rename(&tmp, path)?;
    // the rename itself only survives a power cut once the folder is flushed too
    if let Some(dir) = path.parent() {
        File::open(dir)?.sync_all()?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::msg::{Accent, DateFormat};

    #[test]
    fn round_trip_and_bad_files() {
        let dir = std::env::temp_dir().join(format!("pilota-test-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("settings.json");

        assert_eq!(load(&path), Settings::default()); // missing file
        let custom = Settings { accent: Accent::Cobalt, clock_24h: false, date_format: DateFormat::Mdy };
        save(&path, &custom).unwrap();
        assert_eq!(load(&path), custom);
        fs::write(&path, "{ not json").unwrap();
        assert_eq!(load(&path), Settings::default()); // corrupt file

        fs::remove_dir_all(&dir).unwrap();
    }
}
