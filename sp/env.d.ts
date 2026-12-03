// SpacePress compiles `process.env.NAME` to a server-side environment read,
// which is where Spacefast puts the Space's variables.
// This declaration only keeps the editor's type checker quiet about it.
declare const process: { env: Record<string, string | undefined> };
