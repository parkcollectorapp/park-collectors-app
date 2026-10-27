export const welcomeSubject = "Welcome to Disney Popcorn Bucket Collectors!";

export function welcomeMessage(name: string): string {
  const firstName = name.trim().split(/\s+/u)[0];
  return `Hi ${firstName}, welcome to Disney Popcorn Bucket Collectors! Thanks for joining us — we are collectors too, and this app was built by people who share your love for these buckets. Track your collection, build your wishlist, and buy, sell, and trade with fellow members. We are working hard to build the most accurate and secure collectors buy, sale, and trade app out there — so if you have a suggestion, spot a bucket we are missing, or need anything at all, just let us know. Happy collecting!

— Jeremy, Here We Go Vacations`;
}

export function welcomeEmail(message: string) {
  const escaped = message.replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]!);
  return { subject: welcomeSubject, text: message,
    html: `<div style="font-family:Arial,sans-serif;line-height:1.7;white-space:pre-wrap">${escaped}</div>` };
}
