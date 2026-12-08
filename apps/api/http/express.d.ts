// Compiled by tsc only; never imported at runtime (node type stripping ignores it).
declare global {
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

export {};
