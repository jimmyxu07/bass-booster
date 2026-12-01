// The Big Shoulders Display package maps "./*" to "./*.css" in its exports,
// so the app imports it without a ".css" suffix; these are side-effect CSS
// imports only. TypeScript has no types for them — declare the wildcard.
declare module "@fontsource/big-shoulders-display/*";
