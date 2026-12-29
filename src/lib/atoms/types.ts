export type Point = { x: number; y: number };
export type Configuration = {
  id: string;
  label: string;
  points: readonly Point[];
};
