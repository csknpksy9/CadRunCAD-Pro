import * as Icons from "lucide-react";

export const Icon = ({ name, size = 16, ...p }) => {
  const C = Icons[name] || Icons.Square;
  return <C size={size} strokeWidth={1.6} {...p} />;
};
