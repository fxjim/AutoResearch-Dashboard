declare module "diff" {
  export type Change = {
    added?: boolean;
    removed?: boolean;
    value: string;
    count?: number;
  };

  export function diffWords(oldText: string, newText: string): Change[];
}
