export type Actor = {
  id: string;
  role: string;
};

export const isSalesRep = (actor?: Actor | null): boolean => {
  return actor?.role === "SALES_REP";
};
