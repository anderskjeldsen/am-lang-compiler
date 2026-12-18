const vscode = require('vscode');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const { selectTarget, buildCommand, buildResult, programPath, debugConfig } = require('./launch');

const cpp = 'ms-vscode.cpptools';
const lldb = 'vadimcn.vscode-lldb';

function projectRoot(folder, explicit) {
    if (folder && folder.uri.scheme !== 'file') throw new Error('Open a local AmLang project folder.');
    const editor = vscode.window.activeTextEditor?.document.uri;
    const workspace = folder?.uri.fsPath;
    const active = editor?.scheme === 'file' ? path.dirname(editor.fsPath) : undefined;
    const inside = active && workspace && !path.relative(workspace, active).split(path.sep).includes('..');
    const start = inside ? active : workspace || active;
    if (explicit && (start || path.isAbsolute(explicit))) {
        const base = path.resolve(workspace || start || '/', explicit);
        if (fs.existsSync(path.join(base, 'package.yml'))) return base;
        throw new Error(`No package.yml in ${base}.`);
    }
    for (let dir = start; dir; dir = path.dirname(dir)) {
        if (fs.existsSync(path.join(dir, 'package.yml'))) return dir;
        if (dir === workspace || dir === path.dirname(dir)) break;
    }
    throw new Error('Open an AmLang folder containing package.yml, or set project in the launch configuration.');
}

function settingsFor(project) {
    const settings = vscode.workspace.getConfiguration('amlang', vscode.Uri.file(project));
    return {
        amlcCommand: settings.get('amlcCommand'),
        defaultBuildTarget: settings.get('defaultBuildTarget'),
        gdbPath: settings.get('gdbPath'),
        lldbPath: settings.get('lldbPath')
    };
}

function runBuild(project, target, config, settings, write, token) {
    if (token?.isCancellationRequested) return Promise.resolve(false);
    const { command, args } = buildCommand(settings, project, target, config);
    write(`$ ${[command, ...args].map(arg => JSON.stringify(arg)).join(' ')}`);
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, { cwd: project, stdio: ['ignore', 'pipe', 'pipe'] });
        const cancellation = token?.onCancellationRequested(() => child.kill());
        let result;
        let driverError;
        for (const stream of [child.stdout, child.stderr]) {
            createInterface({ input: stream }).on('line', line => {
                write(line);
                result = buildResult(line, config) ?? result;
                if (line.includes('-debug') && /DWARF|am-cc|unsupported/i.test(line)) driverError = line.trim();
            });
        }
        child.once('error', error => reject(new Error(`Could not run ${command}: ${error.message}`)));
        child.once('close', (code, signal) => {
            cancellation?.dispose();
            if (token?.isCancellationRequested) return resolve(false);
            const completed = config.test ?
                result && result.passed + result.failed > 0 &&
                    (code === 0 || (code === 1 && result.failed > 0)) :
                code === 0 && result?.complete;
            if (!completed) {
                reject(new Error(driverError || `amlc did not report a completed ${config.test ? 'test run with matching tests' : 'build'} (exit ${signal || code}). See the AmLang output.`));
                return;
            }
            resolve(true);
        });
    });
}

function activate(context) {
    const output = vscode.window.createOutputChannel('AmLang');
    const builds = new Map();
    function build(project, target, config, settings, token) {
        const previous = builds.get(project) || Promise.resolve();
        const next = previous.catch(() => {}).then(() =>
            runBuild(project, target, config, settings, line => output.appendLine(line), token));
        builds.set(project, next);
        return next.finally(() => {
            if (builds.get(project) === next) builds.delete(project);
        });
    }

    async function resolve(folder, config, token) {
        try {
            if (!vscode.workspace.isTrusted) throw new Error('Trust this workspace before running the AmLang compiler.');
            const project = projectRoot(folder, config.project);
            const settings = settingsFor(project);
            const target = selectTarget(config, settings, process.platform);
            if (config.platform) selectTarget({ buildTarget: config.platform }, {}, process.platform);
            if (config.request !== 'launch') throw new Error('AmLang supports launch configurations.');
            const cppExtension = vscode.extensions.getExtension(cpp);
            const adapter = cppExtension ? 'cppdbg' : 'lldb';
            const adapterExtension = cppExtension || vscode.extensions.getExtension(lldb);
            if (!adapterExtension) throw new Error(`Install Microsoft C/C++ (${cpp}) or CodeLLDB (${lldb}) to debug AmLang.`);
            if (!cppExtension) {
                vscode.window.showInformationMessage(`Microsoft C/C++ (${cpp}) is missing. Using CodeLLDB.`);
            }
            output.show(true);
            if (!await build(project, target, config, settings, token)) return undefined;
            const program = programPath(project, target, config);
            try {
                await fs.promises.access(program, fs.constants.X_OK);
            } catch {
                throw new Error(`amlc reported completion, but no executable was found at ${program}. Check the compiler, target and platform settings.`);
            }
            await adapterExtension.activate();
            if (token?.isCancellationRequested) return undefined;
            return debugConfig(config, settings, project, target, process.platform, adapter, context.extensionPath);
        } catch (error) {
            vscode.window.showErrorMessage(`AmLang: ${error.message}`);
            return undefined;
        }
    }

    const debug = vscode.debug.registerDebugConfigurationProvider('amlang', {
        resolveDebugConfiguration(folder, config, token) {
            const launch = config.type ? config : { ...config, type: 'amlang', name: 'Debug AmLang', request: 'launch' };
            // VS Code resolves input and workspace variables between these two hooks.
            return JSON.stringify(launch).includes('${') ? launch : resolve(folder, launch, token);
        },
        resolveDebugConfigurationWithSubstitutedVariables: resolve
    });

    function makeTask(definition, folder) {
        const execution = new vscode.CustomExecution(async resolved => {
            const terminal = new vscode.EventEmitter();
            const exit = new vscode.EventEmitter();
            const cancellation = new vscode.CancellationTokenSource();
            return {
                onDidWrite: terminal.event,
                onDidClose: exit.event,
                async open() {
                    let status = 1;
                    try {
                        if (!vscode.workspace.isTrusted) throw new Error('Trust this workspace before building.');
                        const project = projectRoot(folder, resolved.project);
                        const settings = settingsFor(project);
                        const target = selectTarget(resolved, settings, process.platform);
                        output.show(true);
                        if (await build(project, target, resolved, settings, cancellation.token)) {
                            terminal.fire('Build complete\r\n');
                            status = 0;
                        }
                    } catch (error) {
                        terminal.fire(`AmLang: ${error.message}\r\n`);
                    } finally {
                        exit.fire(status);
                        terminal.dispose();
                        exit.dispose();
                        cancellation.dispose();
                    }
                },
                close() { cancellation.cancel(); }
            };
        });
        const task = new vscode.Task(definition, folder, 'build', 'amlang', execution);
        task.group = vscode.TaskGroup.Build;
        return task;
    }

    const tasks = vscode.tasks.registerTaskProvider('amlang', {
        provideTasks() {
            return (vscode.workspace.workspaceFolders || [])
                .filter(folder => folder.uri.scheme === 'file' && fs.existsSync(path.join(folder.uri.fsPath, 'package.yml')))
                .map(folder => makeTask({ type: 'amlang' }, folder));
        },
        resolveTask(task) {
            return typeof task.scope === 'object' ? makeTask(task.definition, task.scope) : undefined;
        }
    });
    context.subscriptions.push(output, debug, tasks);
}

module.exports = { activate };
