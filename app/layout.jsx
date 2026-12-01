import "./globals.css";

export const metadata = {
  title: "Daily History — an almanac of days",
  description:
    "What happened on any date in history. Pick a day, spin a random one, or set it up for your class.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
