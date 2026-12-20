// Vite hands `import x from './file.svg?raw'` over as the file's text
declare module '*?raw' {
  const text: string;
  export default text;
}
