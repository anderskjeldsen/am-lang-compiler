# AmLang for VS Code

Edit AmLang with syntax highlighting, then use F5 to build and debug a native
application or its tests. Open the folder containing `package.yml`, open an
`.aml` file, click in its gutter to set a breakpoint, and select **AmLang**
when VS Code asks which debugger to use. The **AmLang** output channel shows
the build command and compiler diagnostics. **Tasks: Run Build Task** can
also run the detected **amlang: build** task on its own.

## Install

Install the VSIX from **Extensions → … → Install from VSIX…** or run
`code --install-extension amlang-syntax-0.1.0.vsix`. To package this
directory yourself, run `./scripts/package.sh` with `zip` installed. There
is no JavaScript build or dependency installation. The extension retains the
`AmLang.net.amlang-syntax` ID and original grammar.

Requirements:

- VS Code 1.85 or later, on Linux or macOS, with a trusted project workspace.
- An `amlc` that supports `-debug`, such as the V1 0.19.0 development jar or
  a V2 compiler with source debug support. The selected target must build a
  local executable using a GCC-compatible driver.
- Microsoft C/C++ (`ms-vscode.cpptools`) with Python-enabled GDB on Linux
  or LLDB-MI on macOS, including the Xcode LLDB framework. The extension
  uses CodeLLDB (`vadimcn.vscode-lldb`) and its LLDB backend when C/C++ is
  absent. Enable Python scripting in your LLDB installation for the value
  summaries. [Microsoft's LLDB-MI setup](https://code.visualstudio.com/docs/cpp/lldb-mi)

## Launch configurations

Save this as `.vscode/launch.json`. The last two configurations assume
`amlang.amlcCommand` points to V1. With V2, set `"compiler": "v2"` in the
application or full-suite configuration.

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "amlang",
      "request": "launch",
      "name": "Debug AmLang",
      "args": ["--verbose"],
      "stopAtEntry": true,
      "env": { "APP_MODE": "development" }
    },
    {
      "type": "amlang",
      "request": "launch",
      "name": "Debug all tests",
      "test": true
    },
    {
      "type": "amlang",
      "request": "launch",
      "name": "Debug a V1 test",
      "test": true,
      "testClass": "DemoTest",
      "testMethod": "selected"
    }
  ]
}
```

Use `project` to point to a nested package, for example
`"${workspaceFolder}/examples/demo"`. Otherwise the extension searches
up from the active file within the selected workspace folder for the nearest
`package.yml`. Without an active file in that workspace folder, it uses the
workspace folder. `buildTarget` overrides the setting and the host default.
For V2, set `platform` when the package's target ID differs from its native
platform ID, for example `"buildTarget": "dev", "platform": "linux-x64"`.

Applications run from the package folder by default. Tests run from
`test-builds/<target>/test-bin` so staged assets are available. Override the
working directory with `cwd`. The compiler runs tests once before the debug
adapter launches the test executable. A completed run with assertion
failures can still be debugged. With V1, `testClass` alone selects a class
and adding `testMethod` selects one method. V2 runs the full suite because
its generated runner lacks test selection. Arguments are passed as separate
strings. V1 test selectors take precedence over `args`.

## Settings

| Setting | Default | Purpose |
| --- | --- | --- |
| `amlang.amlcCommand` | `amlc` | Compiler executable and optional arguments, for example `java -jar "/opt/AmLang Tools/amlc.jar"`. The extension uses direct process execution, with quoting for paths and no shell expansion. |
| `amlang.defaultBuildTarget` | Empty | Defaults to `linux-x64` on Linux and `macos-arm` on macOS. Set this to your package's native target ID if it differs. |
| `amlang.gdbPath` | Adapter default | GDB executable path for Microsoft C/C++ on Linux. |
| `amlang.lldbPath` | Adapter default | LLDB-MI executable path for Microsoft C/C++ on macOS. CodeLLDB selects its LLDB library independently. |

## Debugging and troubleshooting

- Breakpoints and stepping use the `.aml` lines in emitted DWARF. Step
  granularity follows compiler line mappings. Several native instructions
  can map to the same line, and stepping into runtime code can show C.
  `stopAtEntry` stops at native `main`, before AmLang initialization.
- Watch and Debug Console expressions use C and generated names such as
  `var_total`. For a filtered view of the selected frame, enter
  `-exec amlang-locals` in Microsoft C/C++'s Debug Console or
  `amlang-locals` in CodeLLDB's command mode. That view displays `var_total`
  as `total` and hides `__var*`, `__res*`, `__fun_ptr*`, `__direct_res*`,
  `prop___*` and `__returning*`. The Variables pane can still show native
  names and generated locals.
- The supplied helpers preview UTF-8 Strings, Lists, arrays, nullable
  primitives and references, boxed scalars, and exception messages. String
  previews show up to 256 bytes. Collections show up to 16 elements and
  limit nested rendering. Other objects show their runtime class and
  reference count.
- If builds fail, check the **AmLang** output for the resolved command,
  target and compiler diagnostic. V1 apps use `builds/<target>/bin/app`.
  V2 apps use `builds-v2/bin/<platform>/app`. Test executables have their own
  output directories. If an adapter rejects the executable, check that the
  binary targets the machine running VS Code.
- If a breakpoint stays hollow, check that the line has executable code
  and that the source path in the compiler's debug info is accessible.
  Use launch property `sourceFileMap` to map recorded prefixes to local
  directories when source paths differ.
- AmigaOS, MorphOS, AROS and targets built with am-cc are unsupported.
  The extension launches local native targets and does not attach to a
  running process.
