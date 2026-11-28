// The Worker tests read the committed fixtures and site files through the test runner's
// raw import, since the Worker program types no Node API. The Worker source never
// imports this way: its lint rule allows only zod and its own modules.
declare module '*?raw' {
  const text: string;
  export default text;
}
