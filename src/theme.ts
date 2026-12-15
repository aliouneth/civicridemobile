export const colors = {
  brand50: "#F1F6FC",
  brand100: "#E0EAF6",
  brand200: "#C0D5EC",
  brand300: "#8FB4DA",
  brand400: "#4A88C2",
  brand500: "#014B9A",
  brand600: "#023C84",
  brand700: "#023471",
  brand800: "#022A5F",
  brand900: "#002246",
  accent600: "#CE1824",
  accent700: "#A8121C",
  ink900: "#0F1B2D",
  ink600: "#37475C",
  ink500: "#4A5A70",
  paper: "#F5F7FA",
  card: "#FFFFFF",
  line: "#DCE3EC",
  okFg: "#0F7A3D",
  warnFg: "#8A5A00",
  badFg: "#B3121D",
  infoFg: "#37475C",
  routeFg: "#0A5670",
  aboardFg: "#57389F",
};

export const spacing = (n: number) => n * 4;
export function statusColors(code: string): { bg: string; fg: string } {
  switch (code) {
    case "pending": return { bg: "#E8ECF2", fg: "#37475C" };
    case "assigned": return { bg: "#E0EAF6", fg: "#023471" };
    case "en_route": return { bg: "#FDF3DC", fg: "#8A5A00" };
    case "at_pickup": return { bg: "#EEE8F5", fg: "#57389F" };
    case "transporting": return { bg: "#E0F2F7", fg: "#0A5670" };
    case "at_destination": return { bg: "#E6F4EC", fg: "#0F7A3D" };
    case "completed": return { bg: "#E6F4EC", fg: "#0F7A3D" };
    case "cancelled": return { bg: "#FDE8E9", fg: "#B3121D" };
    default: return { bg: "#E8ECF2", fg: "#37475C" };
  }
}