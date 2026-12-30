// Files embedded in the binary with `with { type: 'text' }`.
declare module '*.md' {
  const text: string;
  export default text;
}
