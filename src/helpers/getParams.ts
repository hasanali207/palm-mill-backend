export const getParam = (param: string | string[]) => {
  if (Array.isArray(param)) {
    throw new Error("Invalid route parameter");
  }
  return param;
};
