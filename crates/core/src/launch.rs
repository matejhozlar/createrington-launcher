use std::{
    fs, io,
    path::{Path, PathBuf},
};

use serde::{Deserialize, Serialize};

use crate::{
    files::missing_is_fine,
    state::{self, Versioned},
};

const PLAY: &str = "--play";
const SERVER: &str = "--server";
const WORLD: &str = "--world";

/// What a shortcut asks the launcher to start: an instance, and the server the game joins or the world it opens once it is up.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "bindings", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "camelCase")]
pub struct LaunchRequest {
    pub instance: String,
    pub server: Option<String>,
    /// The folder of the world under the instance's `saves`.
    pub world: Option<String>,
}

fn filled(value: Option<String>) -> Option<String> {
    value.filter(|value| !value.trim().is_empty())
}

impl LaunchRequest {
    /// Reads the request from a command line without the program's name. `None` when it names no instance.
    pub fn from_args<I, S>(args: I) -> Option<Self>
    where
        I: IntoIterator<Item = S>,
        S: Into<String>,
    {
        let mut instance = None;
        let mut server = None;
        let mut world = None;
        let mut args = args.into_iter().map(Into::into);
        while let Some(arg) = args.next() {
            match arg.as_str() {
                PLAY => instance = args.next(),
                SERVER => server = args.next(),
                WORLD => world = args.next(),
                _ => {}
            }
        }
        Some(Self {
            instance: filled(instance)?,
            server: filled(server),
            world: filled(world),
        })
    }

    /// The command line that asks for this request, as `from_args` reads it.
    pub fn args(&self) -> Vec<String> {
        let mut args = vec![PLAY.to_owned(), self.instance.clone()];
        if let Some(server) = &self.server {
            args.extend([SERVER.to_owned(), server.clone()]);
        }
        if let Some(world) = &self.world {
            args.extend([WORLD.to_owned(), world.clone()]);
        }
        args
    }
}

const RESTART_FILE: &str = "restart.json";
// An update is installed and the launcher is up again within a minute or two. A note older than
// this is of a restart that never came, and the start is one the player asked for.
const RESTART_WITHIN_SECS: u64 = 600;

#[derive(Debug, Serialize, Deserialize)]
struct Restart {
    at: u64,
    request: LaunchRequest,
}

impl Versioned for Restart {
    const FORMAT: u32 = 1;
}

/// A note in the launcher's data folder that the launcher is about to start itself again, as it does for an update, and the request it was started with. Such a start comes with the command line of the one before it, so without the note it would serve the shortcut's request a second time.
#[derive(Debug, Clone)]
pub struct RestartNote {
    path: PathBuf,
}

impl RestartNote {
    pub fn in_folder(folder: &Path) -> Self {
        Self {
            path: folder.join(RESTART_FILE),
        }
    }

    /// Notes the request this start came with, before the launcher starts itself again. Blocks.
    pub fn record(&self, request: &LaunchRequest, at: u64) -> io::Result<()> {
        let restart = Restart {
            at,
            request: request.clone(),
        };
        state::write_compact(&self.path, &restart)
    }

    /// Takes the note away, for a restart that did not happen. Blocks.
    pub fn clear(&self) -> io::Result<()> {
        missing_is_fine(fs::remove_file(&self.path))
    }

    /// Whether a start that comes with `request` at `now` is the restart the note was left for: the same request, within ten minutes of the note. The note is gone afterwards. Blocks.
    pub fn take_for(&self, request: &LaunchRequest, now: u64) -> bool {
        let noted = state::read::<Restart>(&self.path).ok().flatten();
        if let Err(error) = self.clear() {
            log::warn!("could not remove the note of a restart: {error}");
        }
        noted.is_some_and(|restart| {
            restart.request == *request && now.saturating_sub(restart.at) <= RESTART_WITHIN_SECS
        })
    }
}

#[cfg(test)]
mod tests {
    use launcher_testing::Scratch;

    use super::*;

    fn shortcut() -> LaunchRequest {
        LaunchRequest {
            instance: "abc".into(),
            server: Some("mc.example.com".into()),
            world: None,
        }
    }

    #[test]
    fn a_start_after_a_noted_restart_is_that_restart_once() {
        let dir = Scratch::new("restart");
        let note = RestartNote::in_folder(&dir);
        note.record(&shortcut(), 1_000).unwrap();

        assert!(note.take_for(&shortcut(), 1_090));
        assert!(!note.take_for(&shortcut(), 1_091));
        assert!(!dir.join(RESTART_FILE).exists());
    }

    #[test]
    fn a_start_without_a_note_or_after_a_cleared_one_is_the_players() {
        let dir = Scratch::new("restart");
        let note = RestartNote::in_folder(&dir);

        assert!(!note.take_for(&shortcut(), 1_000));
        note.record(&shortcut(), 1_000).unwrap();
        note.clear().unwrap();
        note.clear().unwrap();
        assert!(!note.take_for(&shortcut(), 1_001));
    }

    #[test]
    fn another_request_or_a_late_start_is_the_players_and_takes_the_note() {
        let dir = Scratch::new("restart");
        let note = RestartNote::in_folder(&dir);
        let other = LaunchRequest {
            server: None,
            ..shortcut()
        };

        note.record(&shortcut(), 1_000).unwrap();
        assert!(!note.take_for(&other, 1_001));
        assert!(!note.take_for(&shortcut(), 1_002));

        note.record(&shortcut(), 1_000).unwrap();
        assert!(!note.take_for(&shortcut(), 1_000 + RESTART_WITHIN_SECS + 1));
        note.record(&shortcut(), 1_000).unwrap();
        assert!(note.take_for(&shortcut(), 1_000 + RESTART_WITHIN_SECS));
    }

    #[test]
    fn an_unreadable_note_is_cleared_and_names_no_restart() {
        let dir = Scratch::new("restart");
        let note = RestartNote::in_folder(&dir);
        fs::write(dir.join(RESTART_FILE), "not json").unwrap();

        assert!(!note.take_for(&shortcut(), 1_000));
        assert!(!dir.join(RESTART_FILE).exists());
    }

    #[test]
    fn reads_an_instance_and_a_server() {
        let request = LaunchRequest::from_args(["--play", "abc", "--server", "mc.example.com"]);
        assert_eq!(
            request,
            Some(LaunchRequest {
                instance: "abc".into(),
                server: Some("mc.example.com".into()),
                world: None,
            })
        );
    }

    #[test]
    fn reads_an_instance_and_a_world() {
        let request = LaunchRequest::from_args(["--play", "abc", "--world", "New World (2)"]);
        assert_eq!(
            request,
            Some(LaunchRequest {
                instance: "abc".into(),
                server: None,
                world: Some("New World (2)".into()),
            })
        );
    }

    #[test]
    fn reads_an_instance_alone_between_other_arguments() {
        let request = LaunchRequest::from_args(["--minimized", "--play", "abc"]);
        assert_eq!(
            request,
            Some(LaunchRequest {
                instance: "abc".into(),
                server: None,
                world: None,
            })
        );
    }

    #[test]
    fn asks_for_nothing_without_an_instance() {
        assert_eq!(LaunchRequest::from_args(Vec::<String>::new()), None);
        assert_eq!(
            LaunchRequest::from_args(["--server", "mc.example.com"]),
            None
        );
        assert_eq!(LaunchRequest::from_args(["--play"]), None);
        assert_eq!(LaunchRequest::from_args(["--play", " "]), None);
    }

    #[test]
    fn writes_the_arguments_it_reads() {
        let request = LaunchRequest {
            instance: "abc".into(),
            server: Some("mc.example.com:25566".into()),
            world: None,
        };
        assert_eq!(LaunchRequest::from_args(request.args()), Some(request));
        let world = LaunchRequest {
            instance: "abc".into(),
            server: None,
            world: Some("New World".into()),
        };
        assert_eq!(world.args(), ["--play", "abc", "--world", "New World"]);
        assert_eq!(LaunchRequest::from_args(world.args()), Some(world));
        let alone = LaunchRequest {
            instance: "abc".into(),
            server: None,
            world: None,
        };
        assert_eq!(alone.args(), ["--play", "abc"]);
    }
}
