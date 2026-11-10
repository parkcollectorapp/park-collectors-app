export function DeletionPolicyDetails() {
  return <div className="deletion-policy-grid">
    <section className="deletion-policy-card surface">
      <h2 className="story">What this request covers</h2>
      <p>A request to delete your Park Collectors account and its associated data. Generally covered:</p>
      <ul>
        <li>Your collector profile and sign-in (authentication) account</li>
        <li>Collections, wishlists, and purchase memories</li>
        <li>Personal photos you uploaded</li>
        <li>Private notes</li>
        <li>App usage records</li>
        <li>Messages, subject to the copies held by recipients and any legal obligations</li>
      </ul>
    </section>
    <section className="deletion-policy-card surface">
      <h2 className="story">What may be kept</h2>
      <p>Marketplace order, payment, tax, security, and dispute records are retained only as long as required. If anything is kept, the owner explains what and why in the response.</p>
      <p>A minimal record of this request is kept only as needed to fulfill and document it.</p>
    </section>
    <section className="deletion-policy-card surface">
      <h2 className="story">How and when</h2>
      <p>Nothing is deleted the moment you submit. The owner contacts the email you provide to verify you own the account, then deletes data manually.</p>
      <p>Target completion is within 30 days after identity is verified. Timing and required retention may vary for unresolved orders or legal obligations.</p>
    </section>
  </div>;
}
