const path = require('node:path');

function selectTarget(config, settings, platform) {
    if (platform !== 'linux' && platform !== 'darwin') {
        throw new Error('AmLang debugging requires Linux or macOS.');
    }
    const target = config.buildTarget || settings.defaultBuildTarget ||
        (platform === 'darwin' ? 'macos-arm' : 'linux-x64');
    if (/amiga|morphos|aros|am-cc/i.test(target)) {
        throw new Error(`Target "${target}" is unsupported. AmigaOS, MorphOS, AROS and am-cc targets cannot use -debug.`);
    }
    if (!/^[\w.-]+$/.test(target) || target === '.' || target === '..') {
        throw new Error(`Invalid AmLang build target "${target}".`);
    }
    return target;
}

// Parse quoted arguments without invoking a shell or expanding workspace input.
function commandWords(command) {
    const words = [];
    const tokens = /(?:[^\s"'\\]+|\\[^\r\n]|"[^"\r\n]*"|'[^'\r\n]*')+|\S/g;
    for (const [token] of command.matchAll(tokens)) {
        if (/^["'\\]$/.test(token)) {
            throw new Error('Check the quoting in amlang.amlcCommand.');
        }
        words.push(token.replace(/"([^"]*)"|'([^']*)'|\\(.)/g,
            (_, double, single, escaped) => double ?? single ?? escaped));
    }
    if (!words[0]) throw new Error('Set amlang.amlcCommand to your AmLang compiler command.');
    return words;
}

function testArgs(config, compiler) {
    if (!config.testClass && !config.testMethod) return [];
    if (compiler === 'v2') throw new Error('V2 cannot select an individual test. Remove testClass and testMethod.');
    if (!config.testClass) throw new Error('Set testClass when specifying testMethod.');
    const args = [config.testClass, config.testMethod].filter(Boolean);
    if (args.some(arg => !/^[\p{L}_][\p{L}\p{N}_.]*$/u.test(arg))) {
        throw new Error('Use AmLang class and method names for testClass and testMethod.');
    }
    return args;
}

function buildCommand(settings, project, target, config) {
    const [command, ...prefix] = commandWords(settings.amlcCommand ?? 'amlc');
    const selectors = config.test ? testArgs(config, config.compiler) : [];
    return {
        command,
        args: [...prefix, config.test ? 'test' : 'build', project, '-bt', target, '-debug',
            ...(selectors.length ? ['-tests', selectors.join(' ')] : [])]
    };
}

function buildResult(line, config) {
    const clean = line.replace(/\x1b\[[0-9;]*m/g, '').trim();
    if (config.test) {
        const pattern = config.compiler === 'v2' ?
            /^Tests passed: (\d+), Tests failed: (\d+)$/ :
            /^Final Results - Passed: (\d+), Failed: (\d+), Total: \d+$/;
        const counts = clean.match(pattern);
        if (counts) return { passed: Number(counts[1]), failed: Number(counts[2]) };
    } else if (clean === (config.compiler === 'v2' ? 'Done.' : 'Build complete')) {
        return { complete: true };
    }
    return undefined;
}

function programPath(project, target, config) {
    const platform = config.platform || target;
    if (config.test) {
        return config.compiler === 'v2' ?
            path.join(project, 'test-builds', target, 'v2', 'bin', platform, 'app') :
            path.join(project, 'test-builds', target, 'test-bin', 'test_app');
    }
    return config.compiler === 'v2' ?
        path.join(project, 'builds-v2', 'bin', platform, 'app') :
        path.join(project, 'builds', target, 'bin', 'app');
}

function debugConfig(config, settings, project, target, platform, adapter, extension) {
    const args = config.test && (config.testClass || config.testMethod) ?
        testArgs(config, config.compiler) : config.args || [];
    const program = programPath(project, target, config);
    const cwd = path.resolve(project, config.cwd || (config.test ?
        path.join('test-builds', target, 'test-bin') : '.'));
    const { buildTarget, compiler, project: projectOption, platform: targetPlatform,
        test, testClass, testMethod, env, sourceFileMap, stopAtEntry, ...other } = config;
    const common = { ...other, type: adapter, request: 'launch', program, args, cwd };
    const gdb = adapter === 'cppdbg' && platform === 'linux';
    const helper = path.join(extension, 'debug', gdb ? 'amlang_gdb.py' : 'amlang_lldb.py');
    const lldbImport = `command script import ${JSON.stringify(helper)}`;
    if (adapter === 'lldb') {
        return {
            ...common, env: env || {}, expressions: 'native',
            ...(sourceFileMap ? { sourceMap: sourceFileMap } : {}),
            initCommands: [lldbImport],
            ...(stopAtEntry ? { preRunCommands: ['breakpoint set --name main --one-shot true'] } : {})
        };
    }
    const debuggerPath = gdb ? settings.gdbPath : settings.lldbPath;
    const load = gdb ? `python import runpy; runpy.run_path(${JSON.stringify(helper)})` : lldbImport;
    return {
        ...common,
        MIMode: gdb ? 'gdb' : 'lldb',
        ...(debuggerPath ? { miDebuggerPath: debuggerPath } : {}),
        stopAtEntry: !!stopAtEntry,
        environment: Object.entries(env || {}).map(([name, value]) => ({ name, value })),
        ...(sourceFileMap ? { sourceFileMap } : {}),
        setupCommands: [
            ...(gdb ? [{ text: '-enable-pretty-printing', ignoreFailures: false }] : []),
            { text: `-interpreter-exec console ${JSON.stringify(load)}`, ignoreFailures: false }
        ]
    };
}

module.exports = { selectTarget, buildCommand, buildResult, programPath, debugConfig };
