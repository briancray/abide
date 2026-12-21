// Two servers, each started for Zed and each the project's own where it has one, so a project's
// version wins over a global:
//
// - `abide`, `abide lsp` (RULEBOOK 38.11), for `.abide` files. The server finds each document's
//   app itself, so what this decides is only which `abide` to run: the one the settings name, the
//   one the project installed, or the one on the PATH — in that order.
// - `abide-typescript`, the project's TypeScript 7 language server for `.ts`, `.tsx` and `.js`,
//   started with `runExternalCode` so it runs the content mapper the project's `tsconfig.json`
//   names (RULEBOOK 38.346, 38.348) and types an imported `.abide` by what it takes.
use zed_extension_api::{self as zed, serde_json, settings::LspSettings, LanguageServerId, Result};

struct AbideExtension;

const ABIDE_SERVER: &str = "abide";

// Where a project that depends on abide has its command. It is a Bun script, so Bun runs it.
const INSTALLED_ABIDE: &str = "node_modules/.bin/abide";

// Where a project has its TypeScript: hoisted from abide's own dependency, or linked as a bin where
// the project names it. A Node script, which Bun runs as well.
const INSTALLED_TSC: [&str; 2] = ["node_modules/typescript/bin/tsc", "node_modules/.bin/tsc"];

impl AbideExtension {
    fn abide_command(
        &self,
        env: Vec<(String, String)>,
        worktree: &zed::Worktree,
    ) -> Result<zed::Command> {
        if worktree.read_text_file(INSTALLED_ABIDE).is_ok() {
            if let Some(bun) = worktree.which("bun") {
                return Ok(zed::Command {
                    command: bun,
                    args: vec![
                        format!("{}/{}", worktree.root_path(), INSTALLED_ABIDE),
                        "lsp".into(),
                    ],
                    env,
                });
            }
        }

        if let Some(abide) = worktree.which("abide") {
            return Ok(zed::Command {
                command: abide,
                args: vec!["lsp".into()],
                env,
            });
        }

        Err(format!(
            "abide: no `abide` to run. Install abide in this project ({INSTALLED_ABIDE}, with bun on the PATH), put `abide` on the PATH, or set lsp.abide.binary.path in Zed's settings."
        ))
    }

    fn typescript_command(
        &self,
        env: Vec<(String, String)>,
        worktree: &zed::Worktree,
    ) -> Result<zed::Command> {
        if let Some(bun) = worktree.which("bun") {
            for tsc in INSTALLED_TSC {
                if worktree.read_text_file(tsc).is_ok() {
                    return Ok(zed::Command {
                        command: bun,
                        args: vec![
                            format!("{}/{}", worktree.root_path(), tsc),
                            "--lsp".into(),
                            "--stdio".into(),
                        ],
                        env,
                    });
                }
            }
        }

        Err(String::from(
            "abide-typescript: no TypeScript to run. Install abide in this project (node_modules/typescript comes with it, with bun on the PATH), or set lsp.abide-typescript.binary.path in Zed's settings."
        ))
    }
}

impl zed::Extension for AbideExtension {
    fn new() -> Self {
        AbideExtension
    }

    fn language_server_command(
        &mut self,
        language_server_id: &LanguageServerId,
        worktree: &zed::Worktree,
    ) -> Result<zed::Command> {
        let env = worktree.shell_env();
        let is_abide = language_server_id.as_ref() == ABIDE_SERVER;

        // `"lsp": { "<server>": { "binary": { "path": …, "arguments": […] } } }` in Zed's settings.
        if let Some(binary) = LspSettings::for_worktree(language_server_id.as_ref(), worktree)
            .ok()
            .and_then(|settings| settings.binary)
        {
            if let Some(path) = binary.path {
                let default_arguments = if is_abide {
                    vec!["lsp".into()]
                } else {
                    vec!["--lsp".into(), "--stdio".into()]
                };
                return Ok(zed::Command {
                    command: path,
                    args: binary.arguments.unwrap_or(default_arguments),
                    env,
                });
            }
        }

        if is_abide {
            self.abide_command(env, worktree)
        } else {
            self.typescript_command(env, worktree)
        }
    }

    // TypeScript runs a content mapper only when it is told to — the `--runExternalCode` a command
    // line takes, which its language server takes as this option. What the settings add is kept.
    fn language_server_initialization_options(
        &mut self,
        language_server_id: &LanguageServerId,
        worktree: &zed::Worktree,
    ) -> Result<Option<serde_json::Value>> {
        let configured = LspSettings::for_worktree(language_server_id.as_ref(), worktree)
            .ok()
            .and_then(|settings| settings.initialization_options);
        if language_server_id.as_ref() == ABIDE_SERVER {
            return Ok(configured);
        }
        let mut options = match configured {
            Some(serde_json::Value::Object(map)) => map,
            _ => serde_json::Map::new(),
        };
        options.insert("runExternalCode".into(), serde_json::Value::Bool(true));
        Ok(Some(serde_json::Value::Object(options)))
    }
}

zed::register_extension!(AbideExtension);
