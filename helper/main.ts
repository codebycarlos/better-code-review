// The one program: the native messaging host, or one of its subcommands. Chrome passes the extension's address as the
// first argument, so anything that is not a subcommand is the host.
const [command, ...args] = process.argv.slice(2);
process.umask(0o077);

switch (command) {
  case 'mcp':
    process.exit(await (await import('./mcp.ts')).serve());
  case 'adapter':      // the built-in adapter, started by the host
    await (await import('./adapters/claude/adapter.ts')).main();
    break;
  case 'record':       // the tool an Address run records its work with, started by claude
    await (await import('./adapters/claude/record.ts')).serve(args[0]!);
    break;
  case 'runner':       // one review or Address run, detached so that Chrome can quit
    await (await import('./adapters/claude/runner.ts')).main(args[0]!);
    break;
  case 'install':
    process.exitCode = (await import('./install.ts')).install(args);
    break;
  case 'uninstall':
    process.exitCode = (await import('./install.ts')).uninstall(args);
    break;
  default:
    process.exit(await (await import('./host.ts')).serve());
}

export {};
