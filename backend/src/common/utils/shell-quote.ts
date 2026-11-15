/**
 * Quote a string so a POSIX shell treats it as a single argument.
 * Only for commands we build ourselves; never feed raw user input into shells.
 */
export const shellQuote = (value: string): string =>
  // Close the quote, escape the single quote, reopen: '"'"'.
  `'${value.replace(/'/g, `'\\''`)}'`
