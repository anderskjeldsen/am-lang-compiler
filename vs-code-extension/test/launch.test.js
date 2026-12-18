const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const Module = require('node:module');
const manifest = require('../package.json');
const { selectTarget, buildCommand, buildResult, programPath, debugConfig } = require('../launch');

test('target precedence, host defaults and unsupported targets', () => {
    assert.equal(selectTarget({ buildTarget: 'custom' }, { defaultBuildTarget: 'other' }, 'linux'), 'custom');
    assert.equal(selectTarget({}, { defaultBuildTarget: 'local' }, 'darwin'), 'local');
    assert.equal(selectTarget({}, {}, 'linux'), 'linux-x64');
    assert.equal(selectTarget({}, {}, 'darwin'), 'macos-arm');
    for (const buildTarget of ['amigaos_docker', 'morphos-ppc', 'aros-x64', 'am-cc']) {
        assert.throws(() => selectTarget({ buildTarget }, {}, 'linux'), /cannot use -debug/);
    }
    assert.throws(() => selectTarget({ buildTarget: '..' }, {}, 'linux'), /Invalid/);
    assert.throws(() => selectTarget({}, {}, 'win32'), /requires Linux or macOS/);
});

test('compiler argv supports quotes and preserves the project as one argument', () => {
    assert.deepEqual(buildCommand({ amlcCommand: 'java -jar "/a b/amlc.jar"' }, '/project with spaces',
        'linux-x64', {}), {
        command: 'java',
        args: ['-jar', '/a b/amlc.jar', 'build', '/project with spaces', '-bt', 'linux-x64', '-debug']
    });
    const selected = { test: true, testClass: 'DemoTest', testMethod: 'selected' };
    assert.deepEqual(buildCommand({}, '/p', 'linux-x64', selected).args,
        ['test', '/p', '-bt', 'linux-x64', '-debug', '-tests', 'DemoTest selected']);
    assert.throws(() => buildCommand({}, '/p', 'linux-x64', { ...selected, compiler: 'v2' }), /V2 cannot select/);
    assert.throws(() => buildCommand({ amlcCommand: `java -jar "/unclosed` }, '/p', 'linux-x64', {}), /quoting/);
});

test('compiler-specific result lines reject unrelated output', () => {
    assert.deepEqual(buildResult('\x1b[32mBuild complete\x1b[0m', {}), { complete: true });
    assert.deepEqual(buildResult('Done.', { compiler: 'v2' }), { complete: true });
    assert.equal(buildResult('Build complete with errors', {}), undefined);
    assert.equal(buildResult('Done.', {}), undefined);
    assert.deepEqual(buildResult('Final Results - Passed: 1, Failed: 2, Total: 3', { test: true }),
        { passed: 1, failed: 2 });
    assert.deepEqual(buildResult('Tests passed: 2, Tests failed: 0', { compiler: 'v2', test: true }),
        { passed: 2, failed: 0 });
});

test('application and test executable layouts for each compiler and OS', () => {
    for (const target of ['linux-x64', 'macos-arm']) {
        assert.equal(programPath('/p', target, {}), `/p/builds/${target}/bin/app`);
        assert.equal(programPath('/p', target, { compiler: 'v2' }), `/p/builds-v2/bin/${target}/app`);
        assert.equal(programPath('/p', target, { test: true }), `/p/test-builds/${target}/test-bin/test_app`);
        assert.equal(programPath('/p', target, { compiler: 'v2', test: true }),
            `/p/test-builds/${target}/v2/bin/${target}/app`);
    }
    assert.equal(programPath('/p', 'dev', { compiler: 'v2', platform: 'linux-x64' }),
        '/p/builds-v2/bin/linux-x64/app');
});

test('adapter configurations preserve launch data and translate debugger-specific fields', () => {
    for (const [os, target, mode] of [['linux', 'linux-x64', 'gdb'], ['darwin', 'macos-arm', 'lldb']]) {
        for (const compiler of ['v1', 'v2']) {
            const config = { compiler, args: ['a b'], stopAtEntry: true, cwd: 'data',
                env: { X: 'yes' }, sourceFileMap: { '/old': '/p' } };
            const mi = debugConfig(config, { gdbPath: '/gdb', lldbPath: '/lldb' }, '/p', target, os, 'cppdbg', '/ext with space');
            assert.equal(mi.MIMode, mode);
            assert.equal(mi.miDebuggerPath, '/' + mode);
            assert.equal(mi.program, programPath('/p', target, config));
            assert.equal(mi.cwd, '/p/data');
            assert.equal(mi.stopAtEntry, true);
            assert.deepEqual(mi.args, ['a b']);
            assert.deepEqual(mi.environment, [{ name: 'X', value: 'yes' }]);
            assert.deepEqual(mi.sourceFileMap, { '/old': '/p' });
            assert.match(mi.setupCommands.at(-1).text, new RegExp(`/ext with space/debug/amlang_${mode}\\.py`));
            const lldb = debugConfig({ ...config, test: true, cwd: undefined }, {}, '/p', target, os, 'lldb', '/ext');
            assert.equal(lldb.program, programPath('/p', target, { ...config, test: true }));
            assert.equal(lldb.cwd, `/p/test-builds/${target}/test-bin`);
            assert.deepEqual(lldb.env, { X: 'yes' });
            assert.deepEqual(lldb.sourceMap, { '/old': '/p' });
            assert.match(lldb.initCommands[0], /command script import.*amlang_lldb.py/);
            assert.match(lldb.preRunCommands[0], /--name main/);
        }
    }
});

test('manifest references resolve and task, debugger, snippets and settings agree', () => {
    const c = manifest.contributes;
    const [language] = c.languages;
    const [debuggerType] = c.debuggers;
    assert.equal(language.id, 'amlang');
    assert.equal(c.grammars[0].language, language.id);
    assert.equal(c.breakpoints[0].language, language.id);
    assert.deepEqual(debuggerType.languages, [language.id]);
    assert.deepEqual(c.taskDefinitions.map(def => def.type), ['amlang']);
    const fields = debuggerType.configurationAttributes.launch.properties;
    for (const config of [...debuggerType.initialConfigurations, ...debuggerType.configurationSnippets.map(s => s.body)]) {
        assert.equal(config.type, debuggerType.type);
        assert.equal(config.request, 'launch');
        for (const field of Object.keys(config).filter(key => !['name', 'request', 'type'].includes(key))) {
            assert.ok(fields[field], field);
        }
    }
    for (const file of [manifest.main, language.configuration, c.grammars[0].path]) {
        assert.ok(fs.existsSync(path.join(__dirname, '..', file)));
    }
    const source = fs.readFileSync(path.join(__dirname, '..', manifest.main), 'utf8');
    const settings = [...source.matchAll(/settings\.get\('([^']+)'\)/g)].map(match => 'amlang.' + match[1]);
    assert.deepEqual(Object.keys(c.configuration.properties).sort(), settings.sort());
    assert.deepEqual(c.commands || [], []);
});

test('mocked VS Code launch builds a nested project, falls back and rejects silent failure', async () => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'amlang-launch-'));
    try {
        const root = path.join(temp, 'nested project');
        const bin = path.join(root, 'builds', 'linux-x64', 'bin');
        fs.mkdirSync(bin, { recursive: true });
        fs.writeFileSync(path.join(root, 'package.yml'), '');
        fs.writeFileSync(path.join(bin, 'app'), '', { mode: 0o700 });
        const build = path.join(temp, 'fake compiler.sh');
        fs.writeFileSync(build, `
            [ "$#" -eq 5 ] && [ "$1" = build ] && [ "$2" = "$PWD" ] &&
                [ "$3" = -bt ] && [ "$4" = linux-x64 ] && [ "$5" = -debug ] || exit 3
            printf 'Build complete\\n'
        `);
        const errors = [], info = [], output = [];
        let provider;
        const vscode = {
            Uri: { file: fsPath => ({ scheme: 'file', fsPath }) },
            debug: { registerDebugConfigurationProvider: (type, value) => {
                assert.equal(type, 'amlang');
                provider = value;
            } },
            tasks: { registerTaskProvider: type => assert.equal(type, 'amlang') },
            extensions: { getExtension: id => id === 'vadimcn.vscode-lldb' ? { async activate() {} } : undefined },
            workspace: { isTrusted: true, getConfiguration: () => ({
                get: key => ({
                    amlcCommand: `sh "${build}"`,
                    defaultBuildTarget: 'linux-x64'
                })[key]
            }) },
            window: {
                activeTextEditor: { document: { uri: { scheme: 'file', fsPath: path.join(root, 'Demo.aml') } } },
                createOutputChannel: () => ({ show() {}, appendLine: line => output.push(line) }),
                showErrorMessage: message => errors.push(message),
                showInformationMessage: message => info.push(message)
            }
        };
        const load = Module._load;
        try {
            Module._load = function (name, ...args) {
                return name === 'vscode' ? vscode : load.call(this, name, ...args);
            };
            require('../extension').activate({ subscriptions: [], extensionPath: '/ext' });
        } finally {
            Module._load = load;
        }
        const folder = { uri: vscode.Uri.file(temp) };
        const config = { type: 'amlang', request: 'launch' };
        const result = await provider.resolveDebugConfiguration(folder, config);
        assert.equal(result?.type, 'lldb', [...errors, ...output].join("\n"));
        assert.equal(result.program, path.join(bin, 'app'));
        assert.match(info[0], /ms-vscode\.cpptools/);
        assert.ok(output.includes('Build complete'));
        assert.deepEqual(errors, []);
        fs.writeFileSync(build, 'echo no compiler marker');
        assert.equal(await provider.resolveDebugConfiguration(folder, config), undefined);
        assert.match(errors[0], /did not report a completed build/);
    } finally {
        fs.rmSync(temp, { recursive: true, force: true });
    }
});
