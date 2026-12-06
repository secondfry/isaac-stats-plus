vi.mock("../../Logger", () => ({
  LogLevel: {
    Debug: 0,
    Info: 1,
    Warn: 2,
    Error: 3,
  },
  Logger: new Proxy({}, {
    get: () => () => ({
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    }),
  }),
}));
