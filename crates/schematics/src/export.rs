use std::path::PathBuf;

use launcher_core::files::write_whole;

use crate::error::{blocking, SchematicsError};

// Excel reads a CSV file without this mark in the code page of the system, which breaks every letter outside it.
const UTF8_MARK: [u8; 3] = [0xEF, 0xBB, 0xBF];
const COMMA: char = ',';
const LINE_END: &str = "\r\n";
const FORMULA_STARTS: [char; 6] = ['=', '+', '-', '@', '\t', '\r'];

/// Writes `rows` to the file at `path` as a table a spreadsheet opens, its columns split by the list separator of this computer, which is the one Excel splits a file by.
pub async fn export_table(path: PathBuf, rows: Vec<Vec<String>>) -> Result<(), SchematicsError> {
    blocking(move || {
        let mut bytes = UTF8_MARK.to_vec();
        bytes.extend_from_slice(table_of(&rows, list_separator()).as_bytes());
        write_whole(&path, &bytes).map_err(SchematicsError::Export)
    })
    .await
}

fn table_of(rows: &[Vec<String>], separator: char) -> String {
    let between = separator.to_string();
    let mut table = String::new();
    for row in rows {
        let cells: Vec<String> = row.iter().map(|cell| cell_of(cell, separator)).collect();
        table.push_str(&cells.join(&between));
        table.push_str(LINE_END);
    }
    table
}

fn cell_of(text: &str, separator: char) -> String {
    // A spreadsheet runs a cell that starts with one of these as a formula, and a name comes from a schematic anyone can have made.
    let text = if text.starts_with(FORMULA_STARTS) {
        format!("'{text}")
    } else {
        text.to_owned()
    };
    let needs_quotes =
        text.contains([separator, '"', '\n', '\r']) || text.starts_with(' ') || text.ends_with(' ');
    if needs_quotes {
        format!("\"{}\"", text.replace('"', "\"\""))
    } else {
        text
    }
}

fn separator_of(list: &str) -> char {
    let mut letters = list.chars();
    match (letters.next(), letters.next()) {
        (Some(only), None) if !only.is_alphanumeric() && !['"', '\n', '\r'].contains(&only) => only,
        _ => COMMA,
    }
}

#[cfg(windows)]
fn list_separator() -> char {
    use windows_sys::Win32::Globalization::{GetLocaleInfoEx, LOCALE_SLIST};

    const LONGEST: i32 = 8;
    let mut text = [0u16; LONGEST as usize];
    // SAFETY: a null name asks for the locale of the user, and `text` is as long as the call is told.
    let length =
        unsafe { GetLocaleInfoEx(std::ptr::null(), LOCALE_SLIST, text.as_mut_ptr(), LONGEST) };
    let letters = usize::try_from(length).unwrap_or(0).saturating_sub(1);
    separator_of(&String::from_utf16_lossy(
        text.get(..letters).unwrap_or_default(),
    ))
}

#[cfg(not(windows))]
fn list_separator() -> char {
    separator_of("")
}

#[cfg(test)]
mod tests {
    use std::fs;

    use launcher_testing::Scratch;

    use super::*;

    fn row(cells: &[&str]) -> Vec<String> {
        cells.iter().map(|cell| (*cell).to_owned()).collect()
    }

    #[test]
    fn table_has_a_line_per_row_split_by_the_separator() {
        let rows = [
            row(&["Name", "ID", "Count"]),
            row(&["Andesite Casing", "create:andesite_casing", "1024"]),
        ];
        assert_eq!(
            table_of(&rows, ','),
            "Name,ID,Count\r\nAndesite Casing,create:andesite_casing,1024\r\n"
        );
        assert_eq!(
            table_of(&rows, ';'),
            "Name;ID;Count\r\nAndesite Casing;create:andesite_casing;1024\r\n"
        );
    }

    #[test]
    fn cell_with_the_separator_a_quote_or_a_line_end_is_quoted() {
        assert_eq!(cell_of("Shaft, long", ','), "\"Shaft, long\"");
        assert_eq!(cell_of("Shaft, long", ';'), "Shaft, long");
        assert_eq!(cell_of("Shaft; long", ';'), "\"Shaft; long\"");
        assert_eq!(cell_of("The \"Big\" Gear", ','), "\"The \"\"Big\"\" Gear\"");
        assert_eq!(cell_of("two\nlines", ','), "\"two\nlines\"");
        assert_eq!(cell_of(" padded ", ','), "\" padded \"");
        assert_eq!(cell_of("", ','), "");
    }

    #[test]
    fn cell_a_spreadsheet_would_run_is_written_as_text() {
        for start in ["=", "+", "-", "@"] {
            let formula = format!("{start}HYPERLINK(1)");
            assert_eq!(cell_of(&formula, ';'), format!("'{formula}"));
        }
        assert_eq!(cell_of("=1,2", ','), "\"'=1,2\"");
        assert_eq!(cell_of("\t=1", ','), "'\t=1");
        assert_eq!(cell_of("1024", ','), "1024");
        assert_eq!(cell_of("minecraft:oak_planks", ','), "minecraft:oak_planks");
    }

    #[test]
    fn separator_is_the_one_sign_of_the_system_or_a_comma() {
        assert_eq!(separator_of(";"), ';');
        assert_eq!(separator_of(","), ',');
        assert_eq!(separator_of("\t"), '\t');
        assert_eq!(separator_of(""), ',');
        assert_eq!(separator_of(";;"), ',');
        assert_eq!(separator_of("\""), ',');
        assert_eq!(separator_of("a"), ',');
        assert_eq!(separator_of("\n"), ',');
    }

    #[test]
    fn this_computer_has_a_separator_a_table_can_be_split_by() {
        let separator = list_separator();
        assert_eq!(separator_of(&separator.to_string()), separator);
    }

    #[tokio::test]
    async fn exported_file_starts_with_the_mark_and_holds_the_table() {
        let dir = Scratch::new("export");
        let path = dir.join("lists").join("ship.csv");
        let rows = vec![row(&["Name", "Count"]), row(&["Shaft", "12"])];

        export_table(path.clone(), rows.clone()).await.unwrap();

        let written = fs::read(&path).unwrap();
        assert_eq!(written[..3], UTF8_MARK);
        assert_eq!(
            String::from_utf8(written[3..].to_vec()).unwrap(),
            table_of(&rows, list_separator())
        );
        let left: Vec<_> = fs::read_dir(dir.join("lists")).unwrap().collect();
        assert_eq!(left.len(), 1);
    }

    #[tokio::test]
    async fn export_to_a_place_that_cannot_be_written_says_so() {
        let dir = Scratch::new("export-refused");
        fs::write(dir.join("taken"), b"a file, not a folder").unwrap();
        let path = dir.join("taken").join("ship.csv");

        let error = export_table(path, vec![row(&["Shaft"])]).await.unwrap_err();

        assert!(matches!(error, SchematicsError::Export(_)));
    }
}
