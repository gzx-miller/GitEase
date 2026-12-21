export interface PlannedCommand {
  display: string;
  argv: string[];
}

function quoteArg(arg: string): string {
  if (arg === '') {
    return '""';
  }
  if (/^[A-Za-z0-9_\-./:@^~+=,{}]+$/.test(arg)) {
    return arg;
  }
  return '"' + arg.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}

export function formatCommand(args: string[]): string {
  return ['git', ...args].map(quoteArg).join(' ');
}

export function gitCmd(...args: string[]): PlannedCommand {
  return { argv: args, display: formatCommand(args) };
}
