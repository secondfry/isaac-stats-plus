import * as json from "json";

export interface JsonSerializer {
  encode<TData = unknown>(decoded: TData): string;
  decode<TData = unknown>(encoded: string): TData;
}

// TSTL calls these as methods (with self), which the bare `json` module functions do not accept.
export const jsonSerializer: JsonSerializer = {
  encode<TData = unknown>(decoded: TData): string {
    return json.encode(decoded);
  },
  decode<TData = unknown>(encoded: string): TData {
    return json.decode(encoded) as TData;
  },
};
