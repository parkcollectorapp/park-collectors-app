import { AccountSecurity } from './components/OwnerMembers';
import {
  OwnerCatalogPage,
  OwnerDashboardOverview,
  OwnerMarketplacePage,
  OwnerMembersPage,
  OwnerReportsPage,
  OwnerSitePage,
  OwnerSupportPage,
  OwnerReferralsPage,
} from './components/OwnerDashboardPages';
import { SupportPage } from './components/Support';
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { OriginalPrice } from './components/OriginalPrice';
import { MobileAccountMenu, MobileNotificationLink } from './components/MobileAccountMenu';
import { useNotificationUnread } from './lib/notificationReadState';
import { NewReleaseFeed, upcomingReferenceReleases } from './components/NewReleaseFeed';
import { referenceSaleInput } from './lib/catalogSale';
import { useGetMemberReferenceWishlist, getGetMemberReferenceWishlistQueryKey } from '@workspace/api-client-react';
import { SellToWishlist } from './components/SellToWishlist';
import { MemberWishlistItems } from './components/MemberWishlistItems';
import { MemberHome } from './components/MemberHome';
import './components/home-navigation.css';
import { House } from 'lucide-react';
import { CatalogCharacterGroups } from './components/CatalogCharacterGroups';
import { CatalogQuickBrowse } from './components/CatalogQuickBrowse';
import { ParkBrandSelector } from './components/ParkBrandSelector';
import { matchesBucketParkBrand, type ParkBrand } from './lib/parkBrandFilter';
import { RareFact } from './components/RareFact';
import { BehindBucket } from './components/BehindBucket';
import { BucketMarketplaceEntry } from './components/BucketMarketplaceEntry';
import { CatalogBuyNow, CatalogMarketplaceProvider } from './components/CatalogBuyNow';
import { ReleaseRequestProvider, ReleaseRequestsPage, RequestReleaseButton } from './components/ReleaseRequests';
import { MarketplaceBucketGroups } from './components/MarketplaceBucketGroups';
import { MarketplaceListingEngagement } from './components/MarketplaceListingEngagement';
import { defaultMarketplaceFilters, filterMarketplaceListings } from './lib/marketplaceSearch';
import { MarketplaceFilters } from './components/MarketplaceFilters';
import { listingConditionOptions, splitListingCondition, storeListingCondition } from './lib/listingCondition';
import { CollectorGuideListing } from './components/CollectorGuideListing';
import { MemberTypeField, memberTypeChoice, type MemberType } from './components/MemberTypeField';
import { MarketplaceCountBadge } from './components/MarketplaceCountBadge';
import { MembershipTermsPage } from './components/MembershipTerms';
import { WelcomeGuidePage } from './components/MemberWelcome';
import { ListingWithdrawalDialog } from './components/ListingWithdrawalDialog';
import { MemberUsageTracker } from './components/MemberUsage';
import { AppFeedbackPrompt } from './components/AppFeedbackPrompt';
import { QueryCache, QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { ClerkProvider, SignIn, SignUp, SignInButton, Show, useClerk, useUser } from '@clerk/react';
import { ShareListingButton } from './components/ShareListingButton';
import { ShareBucketButton } from './components/ShareBucketButton';
import { TradingAgreement, validTradingAgreement, type TradingAgreementInput } from './components/TradingAgreement';
import { HomeScreenInstall } from './components/HomeScreenInstall';
import { getGetMyTermsAgreementQueryKey } from '@workspace/api-client-react';
import { publishableKeyFromHost } from '@clerk/react/internal';
import { shadcn } from '@clerk/themes';
import {
  ArrowLeft, ArrowRight, Bookmark, Check, ChevronDown, CircleUserRound,
  Compass, Filter, Heart, LoaderCircle, LockKeyhole, LogOut, Menu, Plus,
  LifeBuoy, MessageCircle, Search, ShieldCheck, Sparkles, Star, Tag, TicketCheck, X,
} from 'lucide-react';
import {
  useGetCollectorSummary, useGetBuckets, useGetBucket, useGetReleases, useGetMyProfile,
  useSaveMyProfile, useGetMyShelf, useUpdateBucketState, useGetListings, useGetReferenceCatalogAdditions, useCreateListing,
  useEditListing, useGetMembers, useGetMember, useGetAdminStats, useGetCollectorRankings, useGetPublicMarketplaceListings, getGetAdminStatsQueryKey, getGetCollectorRankingsQueryKey,
  getGetBucketsQueryKey, getGetMyShelfQueryKey, getGetListingsQueryKey, getGetPublicMarketplaceListingsQueryKey,
  getGetMembersQueryKey, getGetCollectorSummaryQueryKey, getGetBucketQueryKey,
  getGetReleasesQueryKey, getGetMyProfileQueryKey, getGetMemberQueryKey,
} from '@workspace/api-client-react';
import type { Bucket, Listing, ListingInput, ProfileInput } from '@workspace/api-client-react';
import { AccountNotifications } from '@/components/AccountNotifications';
import { PushOwnerSync } from '@/components/PushOwnerSync';
import { Link, Redirect, Route, Switch, Router as WouterRouter, useLocation, useParams, useSearch } from 'wouter';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ContactSection } from '@/components/ContactSection';
import { TriviaTuesdayGate } from '@/components/TriviaTuesdayGate';
import { FigmentReleasePopup } from '@/components/FigmentReleasePopup';
import { AccountDeletionHistory } from '@/components/AccountDeletionHistory';
import '@/components/account-deletion.css';
import { CollectorProfileGate, apiFailure } from '@/components/CollectorProfileGate';
import { toast } from '@/hooks/use-toast';
import { catalogPhotoCredit } from '@/lib/catalogPhotoCredits';
import { catalogDisplayCharacterTags } from '@/lib/catalogBrowseCharacters';
import { ReleaseHistory } from '@/components/ReleaseHistory';
import { catalogOptions, matchesCatalog } from '@/lib/catalogFilters';
import './release-history.css';
import { BucketContributions } from '@/components/BucketContributions';
import { PurchaseDetailsForm } from '@/components/PurchaseDetailsForm';
import { BucketAwardRibbon } from '@/components/BucketAwardRibbon';
import { CollectionPhotoGrid } from '@/components/CollectionPhotoGrid';
import { MarketValueDetails } from './components/MarketValueGuide';
import './collection-details.css';
import './bucket-detail.css';
import { AccountMembership, FreeAccessNote } from '@/components/Membership';
import { safeGetSessionStorageItem } from '@/lib/browserStorage';
import { clearStoredReferralCode, persistReferralCodeFromSearch, storedReferralCode } from '@/lib/referralAttribution';
import { MemberReferrals } from '@/components/MemberReferrals';

import { ProfileShelfTabs } from '@/components/ProfileShelfTabs';
import { CollectorRankingsView } from '@/components/CollectorRankings';
import { ResellerRankingsPage } from '@/components/ResellerRankings';
import { canViewCollection, canViewWishlist } from '@/components/shelfAccess';
import { LandingPage } from '@/components/LandingPage';
import { ListingMoney, OrdersPage, PayoutArea, PayoutCard } from '@/components/Marketplace';
import { ListingSaleFields } from '@/components/ListingSaleFields';
import { SellerShippingAgreement, needsShippingAcknowledgment } from '@/components/SellerShippingAgreement';
import { ListingPhotoPicker, ListingPhotos } from '@/components/ListingPhotos';
import { validateListingMoney } from '@/lib/marketplaceMoney';
import { blankListingInput, categoryLabel, categoryLabels, filterByCategory, isBucketCategory, isReseller, listingCategory, listingToInput, listingDisplayTitle, normaliseListingInput, productCategories, validateCategory, type CategorizedInput, type ProductCategory } from '@/lib/listingCategories';
import { ListingReviewStatus } from '@/components/ListingReviewStatus';
import { isApproved, splitForShopper } from '@/lib/listingReview';
import { SellerFeedback, SellerRatingSummary } from '@/components/SellerReviews';
import { CatalogCategoryPage, CatalogChooser } from '@/components/CatalogChooser';
import { ReferenceWishlistPage, WishlistNav } from '@/components/ReferenceWishlist';
import { CollectionNav, MemberReferenceCollection, ReferenceCollectionPage } from '@/components/ReferenceCollections';
import { ListingCatalogMatch } from '@/components/ListingCatalogMatch';
import { ListingProductCategorySelect } from '@/components/ListingProductCategorySelect';
import { findReferenceCatalogItem, referenceCatalogWithAdditions } from '@/lib/referenceCatalog';
import { CatalogImageSelect } from '@/components/CatalogImageSelect';
import { MarketplaceOffersPanel } from '@/components/MarketplaceOffers';
import { MarketplaceBundle } from '@/components/MarketplaceBundle';
import { MarketplaceBundleShare } from '@/components/MarketplaceBundleShare';
import { parseSharedBundleIds, parseSharedBundleToken, SharedMarketplaceBundle } from '@/components/SharedMarketplaceBundle';
import { marketplaceListingSource } from '@/lib/marketplaceListingSource';
import { CategorySelector } from '@/components/CategorySelector';
import { collectorCategoryCoverImages, collectorCategoryLabel, listingCollectorCategory, marketplaceGroupCounts, type CollectorCategory } from '@/lib/collectorCategories';
import { MessageButton, MessagesPage, useChatUnread } from '@/components/Messages';
import { SponsorBanner } from '@/components/SponsorBanner';
const groupUrl = 'https://www.facebook.com/groups/895327649867493';
const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
const GuestMarketplaceOrderPage = lazy(() => import('./components/GuestMarketplaceOrder').then(module => ({ default: module.GuestMarketplaceOrderPage })));
const NotificationsPage = lazy(() => import('@/components/NotificationsPage').then(module => ({ default: module.NotificationsPage })));
const AccountDeletionPage = lazy(() => import('@/components/AccountDeletionPage').then(module => ({ default: module.AccountDeletionPage })));
const ReviewerSignInPage = lazy(() => import('@/components/ReviewerSignInPage').then(module => ({ default: module.ReviewerSignInPage })));
const ReferenceItemDetail = lazy(() => import('@/components/ReferenceItemDetail').then(module => ({ default: module.ReferenceItemDetail })));
const clerkPubKey = publishableKeyFromHost(window.location.hostname, import.meta.env.VITE_CLERK_PUBLISHABLE_KEY);
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;
function stripBase(path: string) {
  return basePath && path.startsWith(basePath) ? path.slice(basePath.length) || '/' : path;
}
const clerkAppearance = {
  theme: shadcn,
  cssLayerName: 'clerk',
  options: { logoPlacement: 'inside' as const, logoLinkUrl: basePath || '/', logoImageUrl: `${window.location.origin}${basePath}/collectors-logo.png` },
  variables: {
    colorPrimary: '#e7c56f', colorForeground: '#f8f2df', colorMutedForeground: '#c2bdd4', colorDanger: '#e16e6e',
    colorBackground: '#211f43', colorInput: '#17162f', colorInputForeground: '#fff9e9', colorNeutral: '#605a83',
    fontFamily: 'DM Sans', borderRadius: '1rem',
  },
  elements: {
    rootBox: 'w-full flex justify-center',
    cardBox: 'bg-[#211f43] rounded-2xl w-[440px] max-w-full overflow-hidden border border-[#b9954c]',
    card: '!shadow-none !border-0 !bg-transparent !rounded-none', footer: '!shadow-none !border-0 !bg-transparent !rounded-none',
    headerTitle: 'text-[#fff9e9]', headerSubtitle: 'text-[#c2bdd4]', socialButtonsBlockButtonText: 'text-[#fff9e9]',
    formFieldLabel: 'text-[#f5e8c4]', footerActionLink: 'text-[#f2d47f]', footerActionText: 'text-[#c2bdd4]',
    dividerText: 'text-[#c2bdd4]', identityPreviewEditButton: 'text-[#f2d47f]', formFieldSuccessText: 'text-[#bdd9bd]',
    alertText: 'text-[#fff9e9]', logoBox: 'mb-3', logoImage: 'rounded-lg', socialButtonsBlockButton: 'border-[#6e654a] bg-[#181732]',
    formButtonPrimary: 'bg-[#e7c56f] text-[#17152d] hover:bg-[#f3d994]', formFieldInput: 'bg-[#17162f] border-[#655b82] text-[#fff9e9]',
    footerAction: 'text-[#c2bdd4]', dividerLine: 'bg-[#5c5677]', alert: 'bg-[#352849] border-[#8e6a57]',
    otpCodeFieldInput: 'bg-[#17162f] border-[#655b82]', formFieldRow: 'mb-4', main: 'gap-4',
  },
};

function BrandMark({ compact = false }: { compact?: boolean }) {
  return <img className={`brand-logo ${compact ? 'brand-logo-compact' : ''}`} src={`${basePath}/collectors-logo.png`} alt="The Park Collectors App" />;
}

function Ribbon({ onSponsorVisibilityChange }: { onSponsorVisibilityChange: (active: boolean) => void }) {
  return <><SponsorBanner onActiveChange={onSponsorVisibilityChange} /><div className="castle-ribbon"><div className="castle-mark" aria-hidden="true" /><div className="ribbon-content"><div className="ribbon-inner"><Link href="/" className="brand-link" aria-label="The Park Collectors App home"><span className="header-wordmark">The Park Collectors App</span></Link><div className="ribbon-tag"><Sparkles size={14} aria-hidden="true" /> A little magic, kept close</div></div></div></div></>;
}

const nav = [
  ['Home', '/', House],
  ['Catalog', '/catalog', Compass], ['My collection', '/collection', TicketCheck], ['Wishlist', '/wishlist', Heart],
  ['Marketplace', '/listings', Bookmark], ['New releases', '/releases', Sparkles], ['Collectors', '/members', CircleUserRound], ['Messages', '/messages', MessageCircle], ['Support', '/support', LifeBuoy],
] as const;

function Shell({ children }: { children: ReactNode }) {
  const [loc] = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [sponsorBannerActive, setSponsorBannerActive] = useState(false);
  useEffect(()=>setMenuOpen(false),[loc]);
  const { isSignedIn, user } = useUser();
  const { signOut } = useClerk();
  const { data: summary } = useGetCollectorSummary({ query: { queryKey: getGetCollectorSummaryQueryKey(), enabled: Boolean(isSignedIn), refetchInterval: 60_000 } });
  const { data: referenceAdditions } = useGetReferenceCatalogAdditions();
  const newReleaseCount = (summary?.newCount ?? 0) + upcomingReferenceReleases(new Date(), referenceAdditions).length;
  const unreadMessages = useChatUnread(Boolean(isSignedIn));
  const { data: me } = useGetMyProfile({ query: { queryKey: getGetMyProfileQueryKey(), enabled: Boolean(isSignedIn), retry: false } });
  const unreadNotifications = useNotificationUnread(isSignedIn && me?.id === user?.id ? user?.id : undefined);
  return <CatalogMarketplaceProvider memberId={isSignedIn && me?.id === user?.id ? user?.id : undefined}><ReleaseRequestProvider memberId={isSignedIn && me?.id === user?.id ? user?.id : undefined}><div className={`app-shell ${sponsorBannerActive ? 'has-sponsor-banner' : ''}`}><Ribbon onSponsorVisibilityChange={setSponsorBannerActive} /><header className={`topbar ${isSignedIn ? 'topbar-member' : ''}`}>
    {isSignedIn && <button className="menu-toggle button-quiet" type="button" aria-label="Open navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><Menu size={20} /></button>}
    {isSignedIn && <Link href="/" className="mobile-home-link button-quiet" onClick={()=>setMenuOpen(false)} aria-current={loc==='/'?'page':undefined}><House size={18} aria-hidden="true"/>Home</Link>}
    {isSignedIn && <nav className={`main-nav ${menuOpen ? 'nav-open' : ''}`} aria-label="Main navigation">{nav.map(([label, href, Icon]) => {
      return <Link key={href} href={href} onClick={() => setMenuOpen(false)} className={`nav-link ${href==='/messages'?'desktop-messages-link':''} ${loc === href || (href === '/catalog' && loc.startsWith('/catalog/')) || (href==='/members'&&loc==='/leaderboard') || (href === '/messages' && loc.startsWith('/messages/')) || (href === '/collection' && loc.startsWith('/collection/')) ? 'nav-active' : ''}`}><Icon size={16} aria-hidden="true" /><span>{label}</span>{href === '/listings' && <MarketplaceCountBadge enabled={Boolean(isSignedIn && me)} />}{href === '/releases' && <span className="nav-count" aria-label={`${newReleaseCount} new releases`}>{newReleaseCount}</span>}{href === '/messages' && unreadMessages > 0 && <span className="nav-count" data-testid="badge-unread-messages" aria-label={`${unreadMessages} unread messages`}>{unreadMessages}</span>}</Link>;
    })}
      <MobileAccountMenu unread={unreadMessages} unreadNotifications={unreadNotifications} close={()=>setMenuOpen(false)} signOut={()=>{void signOut({redirectUrl:basePath||'/'});}} />
    </nav>}
    <div className="user-nav">{isSignedIn ? <>{me?.name ? <span className="header-identity"><span className="header-name">{me.name}</span>{me.isAdmin && <span className="developer-badge" data-testid="badge-developer"><Star size={10} fill="currentColor" aria-hidden="true" />Developer</span>}</span> : null}<MobileNotificationLink unreadNotifications={unreadNotifications} /><Link href="/account" className="avatar-link" aria-label="Your account"><CircleUserRound size={20} /></Link><button className="text-button logout-button" onClick={() => signOut({ redirectUrl: basePath || '/' })} type="button"><LogOut size={15} /> Sign out</button></> : <><Link href="/listings" className="text-button">Marketplace</Link><Link href="/sign-in" className="text-button">Sign in</Link><Link href="/sign-up" className="button-gold compact-cta">Join</Link></>}</div>
  </header><main className="page-content">{children}</main><Footer /></div></ReleaseRequestProvider></CatalogMarketplaceProvider>;
}

function Footer() {
  return <footer className="site-footer"><div className="gold-line" /><div className="footer-row"><BrandMark compact /><div className="footer-links"><Link href="/privacy">Privacy</Link><Link href="/terms">Terms &amp; agreements</Link><Link href="/account">Account</Link><Link href="/delete-account" data-testid="link-footer-delete-account">Delete account</Link><a href={groupUrl} target="_blank" rel="noreferrer">Facebook group</a></div></div><p>A community for the pieces that hold a little park-day wonder.</p></footer>;
}

function TitleBlock({ eyebrow, title, desc, action }: { eyebrow?: string; title: string; desc?: string; action?: ReactNode }) {
  return <div className="title-block reveal"><div><div className="eyebrow">{eyebrow || 'THE COLLECTOR CABINET'}</div><h1 className="story">{title}</h1>{desc && <p className="intro-copy">{desc}</p>}</div>{action && <div className="title-action">{action}</div>}</div>;
}

function LoadingState() { return <div className="loading-grid" aria-label="Loading"><div className="skeleton skeleton-wide" /><div className="skeleton" /><div className="skeleton" /></div>; }
function ErrorState({ retry }: { retry: () => void }) { return <div className="empty-panel"><ShieldCheck size={26} /><h3 className="story">We hit a small snag</h3><p>That part of the cabinet is taking a moment to open.</p><button className="button-quiet" type="button" onClick={retry}>Try again</button></div>; }
function EmptyState({ title, detail, icon: Icon = Sparkles, action }: { title: string; detail: string; icon?: typeof Sparkles; action?: ReactNode }) {
  return <div className="empty-panel"><div className="empty-icon"><Icon size={25} /></div><h3 className="story">{title}</h3><p>{detail}</p>{action}</div>;
}

function formatMoney(value: number, currency = 'USD') {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
}

function BucketCard({ bucket, owned = false, wishlisted = false, onOwn, onWish }: { bucket: Bucket; owned?: boolean; wishlisted?: boolean; onOwn?: () => void; onWish?: () => void }) {
  const years = [...new Set(bucket.releases.map(release => release.year))].sort((a, b) => a - b);
  const releaseSummary = bucket.releases.length > 1
    ? `${years.join(' & ')} · ${bucket.releases.length} releases`
    : bucket.datePrecision === 'Announced (date TBA)'
    ? `${bucket.year} · Release date to be announced`
    : `${bucket.year}${bucket.park ? ` · ${bucket.park}` : ''}`;
  return <article className="bucket-card surface" data-testid={`card-bucket-${bucket.id}`}>
    <Link href={`/bucket/${bucket.id}`} className={`bucket-art ${bucket.imageUrl ? 'has-bucket-photo' : ''}`} aria-label={`View ${bucket.name}`}>
      {bucket.imageUrl ? <img src={bucket.imageUrl} alt={bucket.name} loading="lazy" /> : <><div className="art-stars"><span /><span /><span /></div><div className="bucket-illustration" aria-hidden="true"><div className="bucket-lid" /><div className="bucket-body"><div className="bucket-stamp"><Sparkles size={24} /><span>PHOTO<br />PENDING</span></div></div><div className="bucket-handle" /></div></>}
      {bucket.isNew && <span className="new-badge">NEW</span>}
    </Link>
    <div className="bucket-details">
      <Link href={`/bucket/${bucket.id}`} className="bucket-title story">{bucket.name}</Link>
      <p className="bucket-meta">{releaseSummary}</p>
      <div className="bucket-tags">{catalogDisplayCharacterTags(bucket.characters ?? []).slice(0, 2).map(c => <span key={c}>{c}</span>)}</div>
      <div className="bucket-insights">
        <span><Star size={13} fill={bucket.aiRatings ? 'currentColor' : 'none'} />{bucket.aiRatings ? `${bucket.aiRatings.source ? 'Guide' : 'AI'} ${bucket.aiRatings.overallRating} / 5` : 'AI rating pending'}</span>
        <span>{bucket.marketValue ? `${formatMoney(bucket.marketValue.low, bucket.marketValue.currency)}–${formatMoney(bucket.marketValue.high, bucket.marketValue.currency)}` : 'Value not verified'}</span>
      </div>
      <div className="bucket-actions">
        {onOwn && <button type="button" className={`icon-action ${owned ? 'selected' : ''}`} onClick={onOwn} aria-label={owned ? 'Remove from collection' : 'Add to collection'} title={owned ? 'In your collection' : 'Add to collection'}><Check size={16} /> <span>{owned ? 'Collected' : 'I have this'}</span></button>}
        {onWish && <button type="button" className={`icon-action ${wishlisted ? 'selected' : ''}`} onClick={onWish} aria-label={wishlisted ? 'Remove from wishlist' : 'Add to wishlist'}><Heart size={16} fill={wishlisted ? 'currentColor' : 'none'} /><span>{wishlisted ? 'Wished' : 'Wish'}</span></button>}
      </div>
      {bucket.id === '310' && bucket.isNew && <p className="bucket-meta">2026 re-release · Available at Disney’s Animal Kingdom</p>}
      {!bucket.isNew && bucket.id !== '310' && <CatalogBuyNow category="bucket" itemId={bucket.id} name={bucket.name}/>}
      <RequestReleaseButton category="bucket" itemId={bucket.id} name={bucket.name} releaseDate={bucket.releaseDate} buyNow={bucket.isNew || bucket.id === '310'}/>
      {onOwn && <BucketMarketplaceEntry bucketId={bucket.id} signedIn />}
    </div>
  </article>;
}

function Catalog() {
  const { isSignedIn } = useUser();
  const [, setLocation] = useLocation();
  const { data: buckets, isLoading, isError, refetch } = useGetBuckets();
  const { data: summary } = useGetCollectorSummary();
  const { data: shelf } = useGetMyShelf({ query: { queryKey: getGetMyShelfQueryKey(), enabled: Boolean(isSignedIn) } });
  const updateState = useUpdateBucketState();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [parkBrand, setParkBrand] = useState<ParkBrand>('all');
  const [filters, setFilters] = useState({ year: '', destination: '', park: '', character: '', season: '', festival: '' });
  const list = buckets || [];
  const owned = new Set(shelf?.owned?.map(b => b.id) || []);
  const wished = new Set(shelf?.wishlist?.map(b => b.id) || []);
  const option = (key: keyof typeof filters) => catalogOptions(list, key);
  const filtered = useMemo(() => list.filter(bucket => matchesCatalog(bucket, search, filters, parkBrand)), [list, search, filters, parkBrand]);
  const toggle = (id: string, field: 'owned' | 'wishlisted', current: boolean) => {
    if (!isSignedIn) { setLocation('/sign-in'); return; }
    updateState.mutate({ id, data: { [field]: !current } }, { onSuccess: () => { void qc.invalidateQueries({ queryKey: getGetMyShelfQueryKey() }); void qc.invalidateQueries({ queryKey: getGetBucketsQueryKey() }); void qc.invalidateQueries({ queryKey: getGetCollectorSummaryQueryKey() }); } });
  };
  const filterLabels: Array<[keyof typeof filters, string]> = [['year', 'Year'], ['destination', 'Destination'], ['park', 'Park'], ['character', 'Character'], ['season', 'Season'], ['festival', 'Festival']];
  return <>
    <div className="home-logo-banner surface"><img src={`${basePath}/collectors-logo.png`} alt="The Park Collectors App logo, with fireworks, a castle, and park collectibles" fetchPriority="high" /></div>
    <section className="hero-cabinet surface">
      <div className="hero-copy"><div className="eyebrow"><Sparkles size={14} /> YOUR PARK-DAY STORY, PIECE BY PIECE</div><h1 className="story">Every bucket holds<br /><em>a little bit of magic.</em></h1><p>Find the keepsakes you love, keep your cabinet close, and share the joy with fellow collectors.</p><div className="hero-buttons"><Link href="/collection" className="button-gold">Open my collection <ArrowRight size={17} /></Link><Link href="/releases" className="button-quiet">See what's new</Link></div><div className="hero-stats"><span><strong>{summary?.catalogCount ?? 0}</strong> cataloged treasures</span><i /><span><strong>{summary?.memberCount ?? 0}</strong> kindred collectors</span></div></div>
      <div className="hero-scene" aria-hidden="true"><div className="firework firework-one" /><div className="firework firework-two" /><div className="hero-castle"><i /><b /><span /></div><div className="hero-glow" /></div>
    </section>
    <div className="sparkle-divider"><span>✦</span><span>✧</span><span>✦</span></div>
    <section className="catalog-section">
      <TitleBlock eyebrow="THE CATALOG" title="Find your next favorite" desc="Browse by character, or refine by year, destination, park, season, and festival." />
      <ParkBrandSelector value={parkBrand} onChange={brand => {
        setParkBrand(brand);
        setFilters(current => ({ ...current, destination: '', park: '' }));
      }} />
      <CatalogQuickBrowse buckets={list} search={search} filters={filters} parkBrand={parkBrand}
        onChange={character => setFilters(current => ({ ...current, character }))} />
      <div className="catalog-tools surface">
        <label className="search-field"><Search size={18} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search characters, movies, parks…" aria-label="Search catalog" data-testid="input-catalog-search" /></label>
        <div className="filters-row"><span className="filter-label"><Filter size={15} /> Refine</span>
          {filterLabels.map(([key, label]) => <label className="select-wrap" key={key}><span className="sr-only">{label}</span><select value={filters[key]} onChange={e => setFilters({ ...filters, [key]: e.target.value })} aria-label={`Filter by ${label}`}><option value="">{label}</option>{option(key).map(o => <option key={o} value={o}>{o}</option>)}</select><ChevronDown size={14} /></label>)}
          {(Object.values(filters).some(Boolean) || parkBrand !== 'all') && <button className="clear-button" onClick={() => { setParkBrand('all'); setFilters({ year: '', destination: '', park: '', character: '', season: '', festival: '' }); }}>Clear all</button>}
        </div>
      </div>
      {isLoading ? <LoadingState /> : isError ? <ErrorState retry={() => void refetch()} /> : filtered.length ? <>
        <div className="results-meta"><span>{filtered.length} {filtered.length === 1 ? 'treasure' : 'treasures'}</span><span>Grouped by character</span></div>
        <CatalogCharacterGroups buckets={filtered} selectedCharacter={filters.character}>
          {b => <BucketCard key={b.id} bucket={b} owned={owned.has(b.id)} wishlisted={wished.has(b.id)} onOwn={() => toggle(b.id, 'owned', owned.has(b.id))} onWish={() => toggle(b.id, 'wishlisted', wished.has(b.id))} />}
        </CatalogCharacterGroups>
      </> : <EmptyState title={list.length ? 'No matching memories yet' : 'The catalog is being gathered'} detail={list.length ? 'Try another search or clear a few filters.' : 'This cabinet stays intentionally empty until real collector records are imported. No sample buckets are shown.'} icon={list.length ? Search : Sparkles} action={list.length ? <button className="button-quiet" onClick={() => { setSearch(''); setFilters({ year: '', destination: '', park: '', character: '', season: '', festival: '' }); }}>Reset filters</button> : undefined} />}
    </section>
  </>;
}

function BucketDetail() {
  const { id = '' } = useParams<{ id: string }>();
  const { isSignedIn } = useUser();
  const [, setLocation] = useLocation();
  const { data: bucket, isLoading, isError, refetch } = useGetBucket(id, { query: { enabled: !!id, queryKey: getGetBucketQueryKey(id) } });
  const { data: shelf, isLoading: shelfLoading, isError: shelfError, refetch: refetchShelf } = useGetMyShelf({ query: { queryKey: getGetMyShelfQueryKey(), enabled: Boolean(isSignedIn) } });
  const mutation = useUpdateBucketState();
  const qc = useQueryClient();
  if (isLoading) return <LoadingState />;
  if (isError || !bucket) return <ErrorState retry={() => void refetch()} />;
  const ownedBucket = shelf?.owned.find(x => x.id === bucket.id);
  const owned = Boolean(ownedBucket);
  const wished = shelf?.wishlist.some(x => x.id === bucket.id) || false;
  const toyStoryLayout = ["Baymax & Mochi", "BDX Droid", "Toy Story Gingerbread House"].includes(bucket.name);
  const hiddenGuideSectionHeadings = [...new Set([...(bucket.name === "Baymax & Mochi"
    ? ["Collector's Snapshot", "Design Highlights", "Buying Checklist", "Collector's Score", "Quick Facts", "Original Selling Locations", "Estimated Market Value", "Collector's Checklist", "Source Note"]
    : bucket.name === "BDX Droid"
      ? ["Collector's Snapshot", "Design Highlights", "Buying Checklist", "Collector's Score", "Quick Facts", "Original Selling Locations"]
      : bucket.id === "universal-japan-monster-hunter-airou"
        ? ["Award Recommendation"]
    : []), "Design Highlights", "Buying Checklist"])];
  const fallbackHighlights = [
    bucket.notes.trim() ? `Catalog note: ${bucket.notes.trim()}` : "",
    bucket.characters.length ? `Characters: ${catalogDisplayCharacterTags(bucket.characters).join(", ")}` : "",
    bucket.seasons.length ? `Season: ${bucket.seasons.join(", ")}` : "",
    bucket.festivals.length ? `Festival: ${bucket.festivals.join(", ")}` : "",
  ].filter(Boolean);
  const setState = (field: 'owned' | 'wishlisted', value: boolean) => {
    if (!isSignedIn) { setLocation('/sign-in'); return; }
    mutation.mutate({ id: bucket.id, data: { [field]: value } }, { onSuccess: () => { void qc.invalidateQueries({ queryKey: getGetMyShelfQueryKey() }); void qc.invalidateQueries({ queryKey: getGetBucketsQueryKey() }); } });
  };
  return <>
    <Link href="/catalog/buckets" className="back-link"><ArrowLeft size={16} /> Back to catalog</Link>
    <BucketAwardRibbon story={bucket.behindBucketStory} />
    <div className="detail-layout">
      <div className="detail-sidebar">
       <div className="detail-art surface">
         <BucketCard bucket={bucket} />
         {catalogPhotoCredit(bucket) && <p className="catalog-photo-credit">{catalogPhotoCredit(bucket)}</p>}
       </div>
        <BehindBucket story={bucket.behindBucketStory} placement="highlights" fallbackHighlights={fallbackHighlights} />
        <BehindBucket story={bucket.behindBucketStory} placement="checklist" bucketId={bucket.id} />
        <section className="detail-collection-panel surface" aria-label="Bucket actions">
         <div className="detail-action-heading">
           <div className="eyebrow">BUCKET ACTIONS</div>
           <h2 className="story">Share, collect, or sell</h2>
         </div>
        <div className="detail-actions">
           <ShareBucketButton id={bucket.id} name={bucket.name} />
          <button className="button-gold" onClick={() => setState('owned', !owned)} disabled={mutation.isPending}><Check size={17} />{owned ? 'In your collection' : 'Add to my collection'}</button>
          <button className="button-quiet" onClick={() => setState('wishlisted', !wished)} disabled={mutation.isPending}><Heart size={16} fill={wished ? 'currentColor' : 'none'} />{wished ? 'On my wishlist' : 'Add to wishlist'}</button>
           <BucketMarketplaceEntry bucketId={bucket.id} signedIn={Boolean(isSignedIn)} inline />
        </div>
        {isSignedIn && (shelfError
          ? <div className="purchase-details-panel surface"><p>Your private collection details could not be loaded.</p><button className="button-quiet" onClick={() => void refetchShelf()}>Try again</button></div>
          : shelfLoading
            ? <p role="status">Loading your private collection details…</p>
            : ownedBucket
              ? <PurchaseDetailsForm key={ownedBucket.id} bucket={ownedBucket} />
              : <p className="collection-details-help">Add this bucket to My Collection to record what you paid, where you acquired it, and a memory.</p>)}
       </section>
      </div>
      <section className="detail-copy surface">
        <div className="eyebrow">{bucket.releases.length > 1 ? `${bucket.releases.length} recorded park releases` : `${bucket.destination} · ${bucket.park}`}</div>
        <h1 className="story">{bucket.name}</h1>
        <p className="detail-year">{bucket.releases.length > 1 ? 'One design · one collection checkbox' : bucket.year}</p>
        <OriginalPrice price={bucket.originalPrice} />
        <BehindBucket story={bucket.behindBucketStory} placement="story" toyStoryLayout={toyStoryLayout} hiddenSectionHeadings={hiddenGuideSectionHeadings} />
        <div className="gold-line" />
        <p className="detail-notes">{bucket.notes || 'A treasured piece of park-day history, ready to find its place in a collector’s cabinet.'}</p>
        <TagGroup label="Characters" values={catalogDisplayCharacterTags(bucket.characters)} />
        <TagGroup label="Season" values={bucket.seasons} />
        <TagGroup label="Festival" values={bucket.festivals} />
        <ReleaseHistory bucket={bucket} />
        <BucketRating bucket={bucket} />
      </section>
      <div className="detail-extras">
        <RareFact fact={bucket.rareFact} />
        <BehindBucket story={bucket.behindBucketStory} placement="sidebar" toyStoryLayout={toyStoryLayout} hiddenSectionHeadings={hiddenGuideSectionHeadings} />
        <section className="market-value-panel surface">
          <div className="eyebrow">COLLECTOR MARKET</div>
          <h2 className="story">Current value</h2>
          {bucket.marketValue ? <>
            <p className="market-value-range">{formatMoney(bucket.marketValue.low, bucket.marketValue.currency)}–{formatMoney(bucket.marketValue.high, bucket.marketValue.currency)}</p>
            <MarketValueDetails marketValue={bucket.marketValue} />
            {bucket.marketValue.sourceUrl && <a href={bucket.marketValue.sourceUrl} target="_blank" rel="noreferrer" className="text-link">View source <ArrowRight size={14} /></a>}
          </> : <>
            <p className="market-value-range">No reliable estimate found yet</p>
            <p className="market-value-source">We only show a range when a source has usable evidence for this exact design. Condition and completeness can change resale prices.</p>
          </>}
          <a href={`https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(`${bucket.name} Disney popcorn bucket`)}&LH_Complete=1&LH_Sold=1`} target="_blank" rel="noreferrer" className="text-link">Search completed sales <ArrowRight size={14} /></a>
        </section>
      </div>
    </div>
    <BucketContributions key={bucket.id} bucket={bucket} signedIn={Boolean(isSignedIn)} />
  </>;
}
function TagGroup({ label, values = [] }: { label: string; values?: string[] }) { if (!values.length) return null; return <div className="tag-group"><span>{label}</span><div>{values.map(v => <i key={v}>{v}</i>)}</div></div>; }

type RatingCategory = 'designAppeal' | 'overallAssessment' | 'rarityLimitedProduction' | 'interactiveFeatures' | 'collectorValuePotential' | 'overallRating';

const ratingCategories: Array<{ key: RatingCategory; label: string }> = [
  { key: 'designAppeal', label: 'Design Appeal' },
  { key: 'overallAssessment', label: 'Overall Assessment' },
  { key: 'rarityLimitedProduction', label: 'Rarity & Limited Production' },
  { key: 'interactiveFeatures', label: 'Interactive Features' },
  { key: 'collectorValuePotential', label: 'Collector Value Potential' },
  { key: 'overallRating', label: 'Overall Rating' },
];

function BucketRating({ bucket }: { bucket: Bucket }) {
  const ratings = bucket.aiRatings;
  return <section className="bucket-rating surface" aria-label="Collector Ratings">
    <div className="eyebrow">Collector Ratings</div>
    <div className="rating-category-list">{ratingCategories.map(({ key, label }) => {
      const score = ratings?.[key];
      return <div className="rating-category-row" key={key}>
        <div className="rating-category-head">
          <span className="rating-category-title">{label}</span>
          <span className="rating-average">{score ? key === 'overallRating' && ratings?.source?.endsWith(' — Overall rating provisional') ? `${score.toFixed(1)} / 5 — Provisional` : `${score} / 5` : ratings?.source ? 'Not supplied' : 'AI score pending'}</span>
        </div>
        <div className="rating-controls" aria-label={`${label}: ${score ?? 'pending'} out of 5 stars`}>
          {[1, 2, 3, 4, 5].map(value => <span key={value} className={`rating-star ${score != null && value <= score ? 'active' : ''}`} aria-hidden="true"><Star size={21} fill={score != null && value <= score ? 'currentColor' : 'none'} /></span>)}
        </div>
      </div>;
    })}</div>
    <p className="rating-hint">{ratings?.source ? `Source: ${ratings.source}. Supplied and verified by the owner; not member votes. Missing categories were not supplied.` : ratings ? `Generated by ${ratings.model} on ${new Date(ratings.generatedAt).toLocaleDateString()}. ${ratings.photoUsed ? 'A catalog photo was available.' : 'No catalog photo was available; this score uses catalog details only.'} These are AI estimates, not member votes or verified resale values.` : 'AI estimates are being prepared for this design.'}</p>
  </section>;
}

function Collection({ wishlist = false }: { wishlist?: boolean }) {
  const { data: shelf, isLoading, isError, refetch } = useGetMyShelf();
  const { data: summary } = useGetCollectorSummary();
  const update = useUpdateBucketState();
  const qc = useQueryClient();
  const [editingBucket, setEditingBucket] = useState<Bucket | null>(null);
  const [details, setDetails] = useState({ purchasePrice: '', purchaseLocation: '', memory: '' });
  const [detailsError, setDetailsError] = useState('');
  const buckets = wishlist ? shelf?.wishlist || [] : shelf?.owned || [];
  const count = wishlist ? buckets.length : buckets.length;
  const targetCount = summary?.targetCount ?? 0;
  const percent = targetCount ? Math.min(100, Math.round(count / targetCount * 100)) : 0;
  const editDetails = (bucket: Bucket) => {
    setEditingBucket(bucket);
    setDetails({
      purchasePrice: bucket.purchasePrice == null ? '' : String(bucket.purchasePrice),
      purchaseLocation: bucket.purchaseLocation ?? '',
      memory: bucket.memory ?? '',
    });
    setDetailsError('');
  };
  const saveDetails = (event: FormEvent) => {
    event.preventDefault();
    if (!editingBucket) return;
    const rawPrice = details.purchasePrice.trim();
    const purchasePrice = rawPrice ? Number(rawPrice) : null;
    if (purchasePrice !== null && (!Number.isFinite(purchasePrice) || purchasePrice < 0)) {
      setDetailsError('Enter a valid purchase price of zero or more.');
      return;
    }
    update.mutate({
      id: editingBucket.id,
      data: {
        purchasePrice,
        purchaseLocation: details.purchaseLocation.trim() || null,
        memory: details.memory.trim() || null,
      },
    }, {
      onSuccess: () => {
        void qc.invalidateQueries({ queryKey: getGetMyShelfQueryKey() });
        setEditingBucket(null);
        setDetailsError('');
      },
      onError: () => setDetailsError('Could not save these private details. Please try again.'),
    });
  };
  return <>
    <TitleBlock eyebrow={wishlist ? 'SOMEDAY, SOON' : 'YOUR PRIVATE CABINET'} title={wishlist ? 'The wish list' : 'My collection'} desc={wishlist ? 'A little list of the memories you hope to bring home.' : 'A personal cabinet of park-day memories, gathered one piece at a time.'} action={<div className="collection-header-actions">{!wishlist && <Link href="/listings" className="button-gold"><Plus size={17} /> List a piece</Link>}<Link href="/privacy" className="text-link">Privacy policy <ArrowRight size={14} /></Link></div>} />
    {!wishlist && <CollectionNav active="buckets" />}
    {wishlist && <WishlistNav active="buckets" />}
    {!wishlist && <div className="progress-panel surface"><div className="progress-top"><div><span className="eyebrow">COLLECTOR CHECKLIST</span><h2 className="story">{count} <span>of {targetCount}</span></h2></div><span className="progress-percent">{percent}%</span></div><div className="progress-track"><span style={{ width: `${percent}%` }} /></div><p>Your checklist is yours to keep. Every mark is a memory found.</p></div>}
    {!wishlist && <p className="collection-details-help">For any bucket below, add what you paid, where you bought it, and a personal memory.</p>}
    {isLoading ? <LoadingState /> : isError ? <ErrorState retry={() => void refetch()} /> : !wishlist && buckets.length ? <CollectionPhotoGrid testPrefix="bucket-collection" items={buckets.map(bucket => ({ id: bucket.id, name: bucket.name, imageUrl: bucket.imageUrl, href: `/bucket/${bucket.id}` }))} /> : buckets.length ? <div className="bucket-grid collection-grid">{buckets.map(bucket => <div className="collection-entry" key={bucket.id}>
      <BucketCard
        bucket={bucket}
        owned={!wishlist}
        wishlisted={wishlist}
        onOwn={() => update.mutate({ id: bucket.id, data: wishlist ? { owned: true, wishlisted: false } : { owned: false } }, { onSuccess: () => {
          void qc.invalidateQueries({ queryKey: getGetMyShelfQueryKey() });
          void qc.invalidateQueries({ queryKey: getGetBucketsQueryKey() });
        } })}
        onWish={wishlist ? () => update.mutate({ id: bucket.id, data: { wishlisted: false } }, { onSuccess: () => void qc.invalidateQueries({ queryKey: getGetMyShelfQueryKey() }) }) : undefined}
      />
      {!wishlist && <>
        {(bucket.purchasePrice != null || bucket.purchaseLocation || bucket.memory) && <div className="collection-private-preview surface">
          <span>{bucket.purchasePrice != null ? `Paid ${formatMoney(bucket.purchasePrice)}` : 'Purchase price not added'}</span>
          {bucket.purchaseLocation && <span> · Bought at {bucket.purchaseLocation}</span>}
          {bucket.memory && <p>{bucket.memory}</p>}
        </div>}
        <button type="button" className="collection-details-button" aria-label={`Add or edit purchase details for ${bucket.name}`} onClick={() => editDetails(bucket)}>
          {bucket.purchasePrice != null || bucket.purchaseLocation || bucket.memory ? 'Edit paid amount & purchase location' : 'Add amount paid & where you bought it'}
        </button>
      </>}
    </div>)}</div> : <EmptyState title={wishlist ? 'Your wish list is waiting' : 'Your cabinet is ready for its first memory'} detail={wishlist ? 'Browse the catalog and save the pieces you hope to find.' : 'Mark a bucket as yours from the catalog. Then use the purchase-details button beneath it to record what you paid and where you bought it.'} icon={wishlist ? Heart : TicketCheck} action={<Link href="/catalog" className="button-gold">Explore the catalog <ArrowRight size={16} /></Link>} />}
    {editingBucket && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setEditingBucket(null); }}>
      <section className="modal surface" role="dialog" aria-modal="true" aria-labelledby="collection-details-title">
        <div className="modal-head"><div><div className="eyebrow">PRIVATE TO YOU</div><h2 className="story" id="collection-details-title">{editingBucket.name}</h2></div><button className="icon-only" type="button" onClick={() => setEditingBucket(null)} aria-label="Close purchase details"><X /></button></div>
        <p className="collection-private-note"><LockKeyhole size={15} /> These notes and purchase details are only visible in your account. They are not shared with members.</p>
        <form className="form-stack" onSubmit={saveDetails}>
          <label>How much did you pay? (USD)<input className="input-night" type="number" min="0" max="99999999.99" step="0.01" value={details.purchasePrice} onChange={event => setDetails({ ...details, purchasePrice: event.target.value })} placeholder="e.g. 35.00" /></label>
          <label>Where did you buy it?<input className="input-night" type="text" maxLength={200} value={details.purchaseLocation} onChange={event => setDetails({ ...details, purchaseLocation: event.target.value })} placeholder="Park, shop, or online seller" /></label>
          <label>Your memory<textarea className="input-night" rows={4} maxLength={2000} value={details.memory} onChange={event => setDetails({ ...details, memory: event.target.value })} placeholder="What do you remember about finding this bucket?" /></label>
          {detailsError && <p className="form-error" role="alert">{detailsError}</p>}
          <button className="button-gold form-submit" type="submit" disabled={update.isPending}>{update.isPending ? 'Saving…' : 'Save to my collection'}</button>
        </form>
      </section>
    </div>}
  </>;
}

function Releases() {
  const { isSignedIn } = useUser();
  const [, setLocation] = useLocation();
  const { data, isLoading, isError, refetch } = useGetReleases({ query: { queryKey: getGetReleasesQueryKey(), refetchInterval: 60_000 } });
  const { data: referenceAdditions } = useGetReferenceCatalogAdditions();
  const { data: shelf } = useGetMyShelf({ query: { queryKey: getGetMyShelfQueryKey(), enabled: Boolean(isSignedIn) } });
  const update = useUpdateBucketState();
  const qc = useQueryClient();
  const updateOrSignIn = (bucketId: string, field: 'owned' | 'wishlisted', value: boolean) => {
    if (!isSignedIn) { setLocation('/sign-in'); return; }
    update.mutate({ id: bucketId, data: { [field]: value } }, { onSuccess: () => void qc.invalidateQueries({ queryKey: getGetMyShelfQueryKey() }) });
  };
  return <><TitleBlock eyebrow="ANNOUNCED · COMING SOON" title="Release watch" desc="New buckets, ice cream buckets, sippers, pins, Loungefly, ears, and medallions from park destinations, with the nearest release dates first." action={isSignedIn ? <Link href="/release-requests" className="button-quiet" data-testid="link-release-requests">Shopper requests</Link> : undefined} /><div className="releases-note surface"><Sparkles size={18} /><span>Upcoming announcements appear here, including those with a release date still to be announced. Dated releases leave this feed on release day (Eastern time), but remain in the catalog. Availability and dates may be unconfirmed where noted.</span></div>{isLoading ? <LoadingState /> : isError ? <ErrorState retry={() => void refetch()} /> : <NewReleaseFeed buckets={data ?? []} referenceAdditions={referenceAdditions} renderBucket={b => <BucketCard key={b.id} bucket={b} owned={shelf?.owned.some(x => x.id === b.id)} wishlisted={shelf?.wishlist.some(x => x.id === b.id)} onOwn={() => updateOrSignIn(b.id, 'owned', !shelf?.owned.some(x => x.id === b.id))} onWish={() => updateOrSignIn(b.id, 'wishlisted', !shelf?.wishlist.some(x => x.id === b.id))} />} />}</>;
}

function Listings({ resellerDashboard: resellerDashboardRequested = false, ownOnly=false, sharedListingId }: { resellerDashboard?: boolean; ownOnly?:boolean; sharedListingId?: string }) {
  // Ordinary members share the seller-management layout without gaining Reseller access.
  const resellerDashboard=resellerDashboardRequested||ownOnly;
  const { isSignedIn } = useUser();
  const search = useSearch();
  const [location, setLocation] = useLocation();
  const bundleParam = new URLSearchParams(search).get('bundle');
  const sharedBundleToken = parseSharedBundleToken(bundleParam);
  const sharedBundleIds = parseSharedBundleIds(bundleParam);
  const hasSharedBundle = Boolean(sharedBundleToken || sharedBundleIds);
  const requestedBucket = new URLSearchParams(search).get('bucketId');
  const requestedReference = new URLSearchParams(search).get('referenceItemId');
  const requestedMember = new URLSearchParams(search).get('wishFor');
  const requestedMemberName = new URLSearchParams(search).get('wishForName');
  const [wishlistRequest,setWishlistRequest]=useState<{memberId:string;name:string;bucketId:string|null;referenceItemId:string|null}|null>(null);
  const usePublicListings = marketplaceListingSource(Boolean(isSignedIn), hasSharedBundle) === 'public';
  const memberListings = useGetListings({ query: { queryKey: getGetListingsQueryKey(), enabled: Boolean(isSignedIn) && !hasSharedBundle } });
  const publicListingsQuery = useGetPublicMarketplaceListings({ query: { queryKey: getGetPublicMarketplaceListingsQueryKey(), enabled: usePublicListings, ...(hasSharedBundle ? { refetchOnMount: 'always' as const } : {}) } });
  const publicListings = publicListingsQuery.data?.map(item => ({
    ...item, memberId: '', memberName: item.sellerName,
    photoSource: 'upload' as const,
    photoIds: [], shippingPrice: 0, packageWeightOz: undefined,
    reviewNote: '', reviewVersion: 1, inventoryVersion: 1,
  })) as Listing[] | undefined;
  const listings = usePublicListings ? publicListings : memberListings.data;
  const isLoading = usePublicListings ? publicListingsQuery.isLoading : memberListings.isLoading;
  const isError = usePublicListings ? publicListingsQuery.isError : memberListings.isError;
  const refetch = () => { if (usePublicListings) void publicListingsQuery.refetch(); else void memberListings.refetch(); };
  const { data: buckets } = useGetBuckets({ query: { queryKey: getGetBucketsQueryKey(), enabled: Boolean(isSignedIn) } });
  const { data: referenceCatalogAdditions } = useGetReferenceCatalogAdditions();
  const { data: profile, isLoading: profileLoading } = useGetMyProfile({ query: { queryKey: getGetMyProfileQueryKey(), enabled: Boolean(isSignedIn) } });
  const create = useCreateListing();
  const edit = useEditListing();
  const qc = useQueryClient();
  const reseller = isReseller(profile);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Listing | null>(null);
  const [duplicating, setDuplicating] = useState(false);
  const [photosBusy, setPhotosBusy] = useState(false);
  const [shippingAccepted, setShippingAccepted] = useState(false);
  const [lanyardIncluded, setLanyardIncluded] = useState(false);
  const [form, setForm] = useState<CategorizedInput>(blankListingInput());
  const [error, setError] = useState('');
  const [withdrawing, setWithdrawing] = useState<Listing | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<ProductCategory | ''>('');
  const [marketSearch, setMarketSearch] = useState('');
  const [marketFilters, setMarketFilters] = useState(defaultMarketplaceFilters);
  const [listingParkBrand, setListingParkBrand] = useState<ParkBrand>('all');
  const [uncatalogedItem, setUncatalogedItem] = useState(false);
  const [marketCategory, setMarketCategory] = useState<CollectorCategory>('buckets');
  const marketplaceResults = useRef<HTMLElement>(null);
  const selectMarketCategory = (category: CollectorCategory) => {
    setMarketCategory(category);
    setMarketFilters(defaultMarketplaceFilters);
    requestAnimationFrame(() => {
      marketplaceResults.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      marketplaceResults.current?.focus({ preventScroll: true });
    });
  };
  const here = ownOnly ? '/my-listings' : resellerDashboard ? '/reseller' : '/listings';
  const isMyListingsRoute = location.split('?')[0] === '/my-listings';
  useEffect(() => {
    if (!requestedBucket && !requestedReference) return;
    if (requestedBucket && !buckets) return;
    const prefilled = requestedReference ? referenceSaleInput(requestedReference)
      : buckets?.some(bucket => bucket.id === requestedBucket) ? blankListingInput(requestedBucket!) : null;
    if (prefilled) {
      setEditing(null);
      setDuplicating(false);
      setForm(prefilled);
      setListingParkBrand('all');
      setLanyardIncluded(false);
      setUncatalogedItem(false);
      setWishlistRequest(requestedMember?{memberId:requestedMember,name:requestedMemberName||'this member',bucketId:requestedBucket,referenceItemId:requestedReference}:null);
      setShippingAccepted(false);
      setError('');
      setOpen(true);
    }
    // Consume the entry request once, so refetches cannot reopen/reset the form.
    setLocation(here, { replace: true });
  }, [requestedBucket, requestedReference, requestedMember, requestedMemberName, buckets, setLocation, here]);
  if (resellerDashboard && profileLoading) return <LoadingState />;
  if (resellerDashboardRequested && !reseller) return <EmptyState title="Reseller dashboard is for Resellers" detail="This workspace opens for members whose account type is Reseller. You can update your member type in account settings." icon={LockKeyhole} action={<Link href="/account" className="button-quiet" data-testid="link-reseller-account">Account settings</Link>} />;
  const ownListings = listings?.filter(l => l.memberId === profile?.id) || [];
  const split = splitForShopper(listings || [], profile?.id);
  const savedOnly = Boolean(isSignedIn && !resellerDashboard && new URLSearchParams(search).get('saved') === '1');
  const marketplaceListings = savedOnly ? split.publicListings.filter(l => l.isFavorited) : split.publicListings;
  const marketCounts = marketplaceGroupCounts(marketplaceListings);
  const marketCategoryImages = useMemo(
    () => collectorCategoryCoverImages(buckets, referenceCatalogWithAdditions(referenceCatalogAdditions)),
    [buckets, referenceCatalogAdditions],
  );
   const currentMarketListings = marketplaceListings.filter(l => listingCollectorCategory(l) === marketCategory);
   const parksForListing = (listing: Listing) => {
     if (listingCategory(listing) === 'bucket') {
       const bucket = buckets?.find(item => item.id === listing.bucketId);
        return [...new Set([listing.park, bucket?.park, ...(bucket?.releases ?? []).map(release => release.park)].filter((park): park is string => Boolean(park?.trim())))];
     }
     const reference = listing.referenceItemId ? findReferenceCatalogItem(listing.referenceItemId, referenceCatalogAdditions) : undefined;
     return [...new Set([...(reference?.resorts ?? []), reference?.location].filter((park): park is string => Boolean(park?.trim())))];
   };
   const filterConditions = [...new Set(currentMarketListings.map(listing => splitListingCondition(listing.condition).condition).filter(Boolean))].sort((a, b) => a.localeCompare(b));
   const filterParks = [...new Set(currentMarketListings.flatMap(parksForListing))].sort((a, b) => a.localeCompare(b));
   const shown = resellerDashboard
     ? filterByCategory(ownListings, categoryFilter)
      : filterMarketplaceListings(currentMarketListings, marketSearch, marketFilters, parksForListing);
  const reset = (listing?: Listing, duplicate = false) => {
    const nextForm = listing ? listingToInput(listing, duplicate ? 'duplicate' : 'edit') : blankListingInput();
    const conditionDetails = splitListingCondition(nextForm.condition);
    nextForm.condition = conditionDetails.condition;
    setWishlistRequest(null);
    setEditing(listing && !duplicate ? listing : null);
    setDuplicating(Boolean(listing && duplicate));
    setForm(nextForm);
    setLanyardIncluded(conditionDetails.lanyardIncluded);
    setListingParkBrand('all');
    setUncatalogedItem(Boolean(listing && (isBucketCategory(listing.productCategory) ? !nextForm.bucketId : !nextForm.referenceItemId)));
    setShippingAccepted(false);
    setError('');
    setOpen(true);
  };
   const submit = (e: FormEvent) => { e.preventDefault(); if (photosBusy) return; if (needsShippingAcknowledgment(form.type, shippingAccepted)) { setError('Please acknowledge the shipping expectations before submitting your listing.'); return; } const catError = validateCategory(form); if (catError) { setError(catError); return; } if (!form.condition.trim()) { setError('Choose the item\'s condition.'); return; } const moneyError = validateListingMoney(form.type, form.price, form.shippingPrice, form); if (moneyError) { setError(moneyError); return; } const data = normaliseListingInput({ ...form, condition: storeListingCondition(form.condition, form.productCategory, lanyardIncluded) }) as ListingInput; const onDone = () => { void qc.invalidateQueries({ queryKey: getGetListingsQueryKey() }); void qc.invalidateQueries({ queryKey: getGetMyShelfQueryKey() }); void qc.invalidateQueries({ queryKey: getGetAdminStatsQueryKey() }); setOpen(false); toast({ title: 'Sent for owner approval', description: 'Your listing will appear in the marketplace once the owner approves it.' }); }; const onError = (error: unknown) => setError(apiFailure(error).data?.error || 'Could not save this listing. Please try again.'); if (editing) edit.mutate({ id: editing.id, data }, { onSuccess: onDone, onError }); else create.mutate({ data }, { onSuccess: onDone, onError }); };
  const deleteOne = (listing: Listing) => setWithdrawing(listing);
  const nonBucket = !isBucketCategory(form.productCategory);
  const hasCatalogSelection = isBucketCategory(form.productCategory) ? Boolean(form.bucketId) : Boolean(form.referenceItemId);
  const card = (item: Listing) => {
    const compact = !ownOnly && !resellerDashboard && !sharedListingId;
    const isOwn = profile?.id === item.memberId;
    return <article key={item.id} className={`listing-card surface ${compact ? 'marketplace-listing-compact' : ''}`} data-testid={`card-listing-${item.id}`}>
      {compact ? <>
        <span className="sr-only">{listingDisplayTitle(item)} listing</span>
        <div className="marketplace-listing-photo">
          <ListingPhotos
            listing={item}
            compact
            detailHref={`/listings/${encodeURIComponent(item.id)}`}
            detailLabel={listingDisplayTitle(item)}
          />
          <MarketplaceListingEngagement listingId={item.id} viewCount={item.viewCount} isFavorited={item.isFavorited} signedIn={Boolean(isSignedIn)} canFavorite={!profile || profile.id !== item.memberId} />
        </div>
        <ListingMoney item={item} compact isOwn={isOwn} signedIn={Boolean(isSignedIn)} guestCheckout={!isSignedIn} marketplaceListings={listings} />
        <Link className="small-action listing-detail-link" href={`/listings/${encodeURIComponent(item.id)}`} data-testid={`link-listing-details-${item.id}`}>View full listing</Link>
        {item.type === 'trade' && isSignedIn && <div className="listing-controls"><MessageButton memberId={item.memberId} memberName={item.memberName} label="Message Seller" testId={`button-message-seller-${item.id}`} /></div>}
        {isApproved(item) && item.status === 'listed' && <ShareListingButton id={item.id} name={listingDisplayTitle(item)} />}
      </> : <>
        <div className="listing-heading"><span className="listing-type">{item.type}</span><span className="listing-category" data-testid={`text-category-${item.id}`}>{categoryLabel(item)}</span><span className="listing-date">{new Date(item.createdAt).toLocaleDateString()}</span></div>
        {!resellerDashboard && <MarketplaceListingEngagement listingId={item.id} viewCount={item.viewCount} isFavorited={item.isFavorited} signedIn={Boolean(isSignedIn)} canFavorite={!profile || profile.id !== item.memberId} />}
        <ListingPhotos listing={item} />
        <h2 className="story">{listingDisplayTitle(item)}</h2>
        {item.listingTitle && item.listingTitle !== item.bucketName && (
          <p className="listing-catalog-reference listing-by">Catalog item: {item.bucketName}</p>
        )}
        {!resellerDashboard && (
          <>
            <div className="listing-by">
              Shared by {isSignedIn ? <><Link href={`/members/${item.memberId}`}>{item.memberName}</Link><SellerRatingSummary sellerId={item.memberId} /></> : <span>{item.memberName}</span>}
            </div>
            {isSignedIn && (
              <div className="listing-controls">
                <MessageButton memberId={item.memberId} memberName={item.memberName} label="Message Seller" testId={`button-message-seller-${item.id}`} />
              </div>
            )}
          </>
        )}
        {isOwn && <ListingReviewStatus listing={item} />}
        <div className="listing-facts"><span>{item.condition}</span>{item.park && <span>Park: {item.park}</span>}</div>
        <ListingMoney item={item} isOwn={isOwn} signedIn={Boolean(isSignedIn)} guestCheckout={!isSignedIn} marketplaceListings={listings} showShippingOrigin={Boolean(sharedListingId)} />
        {item.notes && <p className="listing-notes">{item.notes}</p>}
        {isApproved(item) && item.status === 'listed' && <ShareListingButton id={item.id} name={listingDisplayTitle(item)} />}
        {isOwn && <div className="listing-controls"><button className="small-action" data-testid={`button-edit-listing-${item.id}`} onClick={() => reset(item)}>{isApproved(item) ? 'Edit' : 'Edit & resubmit'}</button>{resellerDashboard && <button className="small-action" data-testid={`button-duplicate-listing-${item.id}`} onClick={() => reset(item, true)}>Duplicate as new</button>}{item.status === 'listed' && <button className="small-action danger-action" data-testid={`button-remove-listing-${item.id}`} onClick={() => deleteOne(item)}>Cancel / delete</button>}</div>}
      </>}
    </article>;
  };
  if (sharedListingId) {
    const shared = split.publicListings.find(item => item.id === sharedListingId);
    return <>
      <TitleBlock eyebrow="THE COLLECTOR EXCHANGE" title="Marketplace listing" action={<Link href="/listings" className="button-quiet">Browse Marketplace</Link>} />
      {isLoading ? <LoadingState /> : isError ? <ErrorState retry={refetch} /> : shared
        ? <div className="listing-grid">{card(shared)}</div>
        : <EmptyState title="This listing is no longer available" detail="It may have sold, been removed, or be waiting for approval. Browse Marketplace for other listings." action={<Link href="/listings" className="button-gold">Browse Marketplace</Link>} />}
    </>;
  }
  if (bundleParam !== null) {
    return <>
      <TitleBlock eyebrow="THE COLLECTOR EXCHANGE" title="Shared marketplace bundle" action={<Link href="/listings" className="button-quiet">Browse Marketplace</Link>} />
      {isLoading ? <LoadingState /> : isError ? <ErrorState retry={refetch} /> : sharedBundleIds
        ? <SharedMarketplaceBundle listings={split.publicListings} ids={sharedBundleIds} token={sharedBundleToken ?? undefined} guest={!isSignedIn} meId={profile?.id} />
        : sharedBundleToken
          ? <SharedMarketplaceBundle listings={split.publicListings} token={sharedBundleToken} guest={!isSignedIn} meId={profile?.id} />
        : <EmptyState title="This bundle link is not valid" detail="Ask the seller to create a new bundle link with at least two available listings." action={<Link href="/listings" className="button-gold">Browse Marketplace</Link>} />}
    </>;
  }
  return <>
    {ownOnly ? <TitleBlock eyebrow="YOUR MARKETPLACE ITEMS" title="My listings" desc="Check and manage your listings across all collectible categories, including items awaiting approval." action={<div className="collection-header-actions"><Link href="/listings" className="button-quiet">Browse marketplace</Link><Link href="/orders" className="button-quiet">My orders</Link><button className="button-gold" onClick={()=>reset()}><Plus size={17}/>New listing</button></div>}/> : resellerDashboard
      ? <TitleBlock eyebrow="RESELLER DASHBOARD" title="Your reseller shelf" desc="Every piece you have listed, in one place. Popcorn Bucket, Sippers, Pins, Loungefly, Medallions, and Ears listings each stay separate." action={<div className="collection-header-actions"><Link href="/listings" className="button-quiet" data-testid="link-public-marketplace">Public marketplace</Link><Link href="/orders" className="button-quiet" data-testid="link-orders">My orders</Link><Link href="/release-requests" className="button-quiet" data-testid="link-reseller-release-requests">Paid requests</Link><Link href="/reseller-rankings" className="button-quiet" data-testid="link-reseller-rankings">Top resellers</Link><button className="button-gold" data-testid="button-create-listing" onClick={() => reset()}><Plus size={17} /> New listing</button></div>} />
      : isSignedIn
        ? <TitleBlock eyebrow="THE COLLECTOR EXCHANGE" title={savedOnly ? "Saved marketplace listings" : "Trade a little magic"} desc={savedOnly ? "Listings you saved to keep an eye on. Sold or unavailable items leave this view." : "A respectful place for collectors to find a new home for a piece or meet a trade."} action={<div className="collection-header-actions">{savedOnly ? <Link href="/listings" className="button-quiet" data-testid="link-browse-all-listings">Browse all listings</Link> : <Link href="/listings?saved=1" className="button-quiet" data-testid="link-saved-listings"><Heart size={15} />Saved listings</Link>}<Link href="/my-listings" className="button-quiet" data-testid="link-my-listings">My listings</Link><Link href="/offers" className="button-quiet" data-testid="link-marketplace-offers"><Tag size={15} />Offers</Link>{reseller && <Link href="/reseller" className="button-quiet" data-testid="link-reseller-dashboard">Reseller dashboard</Link>}<Link href="/orders" className="button-quiet" data-testid="link-orders">My orders</Link><Link href="/reseller-rankings" className="button-quiet" data-testid="link-reseller-rankings">Top resellers</Link><button className="button-gold" data-testid="button-create-listing" onClick={() => reset()}><Plus size={17} /> Create listing</button></div>} />
        : <TitleBlock eyebrow="THE PARK COLLECTORS APP" title="Marketplace" desc="Browse owner-approved listings from collectors. Check out securely without creating an account." />}
      {ownOnly && isMyListingsRoute && isSignedIn && !isLoading && !isError && <MarketplaceBundleShare listings={ownListings} meId={profile?.id} />}
     {!resellerDashboard && <section className="marketplace-search surface" aria-label="Search marketplace">
       <label className="marketplace-search-label" htmlFor="marketplace-search-input">Search marketplace</label>
       <div className="search-field">
         <Search size={17} aria-hidden="true" />
         <input id="marketplace-search-input" type="search" value={marketSearch} onChange={event => setMarketSearch(event.target.value)} placeholder="Item, seller, condition, or details" autoComplete="off" data-testid="input-marketplace-search" />
         {marketSearch && <button type="button" className="clear-button marketplace-search-clear" onClick={() => setMarketSearch('')} data-testid="button-clear-marketplace-search">Clear search</button>}
       </div>
       <p className="marketplace-search-hint">Searches listings in {collectorCategoryLabel(marketCategory).toLowerCase()}.</p>
     </section>}
     {!resellerDashboard && <CategorySelector label="Marketplace categories" testPrefix="marketplace" active={marketCategory} counts={isLoading || isError ? undefined : marketCounts} images={marketCategoryImages} status={isLoading ? 'loading' : isError ? 'error' : 'ready'} onSelect={selectMarketCategory} onRetry={() => void refetch()} />}
     {!resellerDashboard && <MarketplaceFilters
       filters={marketFilters}
       conditions={filterConditions}
       parks={filterParks}
       onChange={patch => setMarketFilters(current => ({ ...current, ...patch }))}
       onClear={() => setMarketFilters(defaultMarketplaceFilters)}
     />}
    <section ref={marketplaceResults} tabIndex={-1} aria-label="Marketplace results" style={{ scrollMarginTop: 160 }}>
     {!resellerDashboard && <h2 className="story" aria-live="polite">{collectorCategoryLabel(marketCategory)} · {isLoading ? 'Loading…' : isError ? 'Count unavailable' : marketSearch.trim() ? `${shown.length} ${shown.length === 1 ? 'match' : 'matches'}` : `${marketCounts[marketCategory]} ${marketCounts[marketCategory] === 1 ? 'item' : 'items'}`}</h2>}
    {resellerDashboard && <div className="filters-row reseller-filters" role="group" aria-label="Filter by category"><span className="filter-label"><Filter size={15} /> Category</span><label className="select-wrap"><span className="sr-only">Category</span><select value={categoryFilter} data-testid="select-category-filter" onChange={e => setCategoryFilter(e.target.value as ProductCategory | '')}><option value="">All categories</option>{productCategories.map(c => <option key={c} value={c}>{categoryLabels[c]}</option>)}</select><ChevronDown size={14} /></label><span className="results-meta">{shown.length} of {ownListings.length} listings</span></div>}
    {isLoading ? <LoadingState /> : isError ? <ErrorState retry={() => void refetch()} /> : shown.length
      ? resellerDashboard ? <div className="listing-grid">{shown.map(card)}</div> : <MarketplaceBucketGroups listings={shown} buckets={buckets} renderListing={card} />
       : <EmptyState title={resellerDashboard ? (ownListings.length ? 'Nothing in this category' : 'No listings just yet') : marketSearch.trim() ? 'No matching listings' : savedOnly ? 'No saved listings yet' : `No ${collectorCategoryLabel(marketCategory).toLowerCase()} listed right now`} detail={resellerDashboard ? (ownListings.length ? 'Try another category or create a new listing.' : 'Your listings will appear here once you post a piece.') : marketSearch.trim() ? 'Try a different item name, seller, condition, or detail—or clear the search to see every listing in this category.' : savedOnly ? 'Save a marketplace listing with the heart button and it will appear here.' : marketplaceListings.length ? 'Choose another category above, or list a piece of your own.' : 'The exchange will grow as collectors post pieces for sale or trade.'} icon={savedOnly ? Heart : Bookmark} action={isSignedIn ? <button className="button-quiet" onClick={() => reset()}>Create a listing</button> : undefined} />}
    </section>
    <div className="community-note"><LockKeyhole size={16} /><span>Connect with care. Sale payments happen only through platform Stripe checkout. No direct payments, and never share payment details in public notes.</span></div>
    {isSignedIn && <MarketplaceOffersPanel />}
    {isSignedIn && <PayoutCard />}
     {!resellerDashboard && !isLoading && !isError && <MarketplaceBundle listings={split.publicListings} meId={profile?.id} guest={!isSignedIn} />}
    {withdrawing && <ListingWithdrawalDialog listing={withdrawing} onClose={() => setWithdrawing(null)} />}
    {!resellerDashboard && !isLoading && !isError && (split.awaiting.length > 0 || split.changesNeeded.length > 0) && <section className="own-review-group" data-testid="section-my-unapproved-listings">
      {split.changesNeeded.length > 0 && <div className="own-review-group" data-testid="group-changes-needed"><TitleBlock eyebrow="ONLY YOU CAN SEE THESE" title="Changes needed" desc="The owner asked for a few changes. Edit a listing to send it back for review." /><div className="listing-grid">{split.changesNeeded.map(card)}</div></div>}
      {split.awaiting.length > 0 && <div className="own-review-group" data-testid="group-awaiting-approval"><TitleBlock eyebrow="ONLY YOU CAN SEE THESE" title="My listings awaiting approval" desc="Shoppers will see these once the owner approves them." /><div className="listing-grid">{split.awaiting.map(card)}</div></div>}
    </section>}
    {!resellerDashboard && isSignedIn && <CollectorGuideListing />}
    {open && <div className="modal-backdrop listing-modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget && !photosBusy && !create.isPending && !edit.isPending) setOpen(false); }}><section className="modal surface" role="dialog" aria-modal="true" aria-labelledby="listing-form-title">
      <div className="modal-head"><div><span className="eyebrow">{editing ? 'UPDATE YOUR POST' : duplicating ? 'A FRESH COPY' : 'SHARE WITH COLLECTORS'}</span><h2 className="story" id="listing-form-title">{editing ? 'Edit listing' : duplicating ? 'Duplicate as new listing' : 'New listing'}</h2></div><button className="icon-only" disabled={photosBusy || create.isPending || edit.isPending} onClick={() => setOpen(false)} aria-label="Close listing form"><X /></button></div>
      <form onSubmit={e=>{
        if(wishlistRequest && (form.type==='trade'||(wishlistRequest.referenceItemId
          ? form.referenceItemId!==wishlistRequest.referenceItemId
          : !isBucketCategory(form.productCategory)||form.bucketId!==wishlistRequest.bucketId))) {
          e.preventDefault();setError('Keep the wishlist item selected and choose Sale or Both. To sell a different item, close this form and start a new Marketplace listing.');return;
        }
        submit(e);
      }} className="form-stack">
        {wishlistRequest&&<p role="status">Creating a listing for an item on {wishlistRequest.name}’s wish list. Matching members are notified after owner approval. This is a public listing, not a private reservation.</p>}
        <p className="listing-form-review-note" data-testid="text-listing-approval-notice">{editing ? 'Saving changes sends this listing back to the owner for review. It is hidden from shoppers until approved again.' : 'Every new listing is reviewed by the owner before shoppers can see it.'}</p>
        {form.type !== 'trade' && <SellerShippingAgreement accepted={shippingAccepted} onChange={setShippingAccepted} />}
        {editing && editing.reviewStatus === 'rejected' && editing.reviewNote && <p className="form-error" data-testid="text-edit-review-note">Owner note: {editing.reviewNote}</p>}
        {!wishlistRequest && <ListingProductCategorySelect value={form.productCategory ?? 'bucket'} onChange={productCategory => {
          setForm(current => ({
            ...current,
            productCategory,
            bucketId: '',
            itemTitle: '',
            listingTitle: null,
            referenceItemId: null,
            saleUnit: 'single',
            itemCount: 1,
            photoSource: 'upload',
            photoIds: [],
          }));
          setLanyardIncluded(false);
          setListingParkBrand('all');
          setUncatalogedItem(false);
          setError('');
        }} />}
        {!wishlistRequest && <ParkBrandSelector includeOther label="Filter catalog by park" value={listingParkBrand} onChange={brand => {
          setListingParkBrand(brand);
          setUncatalogedItem(false);
          setForm(current => ({ ...current, bucketId: '', referenceItemId: null, itemTitle: '', listingTitle: null }));
        }} />}
        {uncatalogedItem
          ? <><label>Item title<input className="input-night" data-testid="input-item-title" maxLength={200} value={form.itemTitle ?? ''} onChange={e => setForm({ ...form, itemTitle: e.target.value })} placeholder={nonBucket ? 'Enter the collectible name' : 'Enter the popcorn bucket name'} /></label><button type="button" className="text-button" data-testid="button-choose-catalog-item" onClick={() => { setUncatalogedItem(false); setForm(current => ({ ...current, bucketId: '', referenceItemId: null, itemTitle: '', listingTitle: null })); }}>Choose a catalog item instead</button></>
          : nonBucket
            ? <><ListingCatalogMatch form={form} onChange={setForm} parkBrand={listingParkBrand} /><button type="button" className="text-button" data-testid="button-add-uncataloged-item" onClick={() => { setUncatalogedItem(true); setForm(current => ({ ...current, bucketId: '', referenceItemId: null, itemTitle: '', listingTitle: null })); }}>Enter an uncataloged item</button></>
            : <><CatalogImageSelect
              label="Bucket"
              options={(buckets ?? []).filter(bucket => matchesBucketParkBrand(bucket, listingParkBrand)).map(bucket => ({
                id: bucket.id, name: bucket.name, year: bucket.year, imageUrl: bucket.imageUrl,
              }))}
              value={form.bucketId}
              placeholder="Choose from catalog"
              testId="select-listing-bucket"
              onChange={bucketId => setForm({ ...form, bucketId, itemTitle: '', listingTitle: null })}
            /><button type="button" className="button-quiet listing-uncataloged-button" data-testid="button-add-uncataloged-item" onClick={() => { setUncatalogedItem(true); setForm(current => ({ ...current, bucketId: '', referenceItemId: null, itemTitle: '', listingTitle: null })); }}>Enter an Uncataloged Bucket</button></>}
        {hasCatalogSelection && !uncatalogedItem && <label>Custom listing title (optional)<input className="input-night" data-testid="input-listing-title" value={form.listingTitle ?? ''} onChange={e => setForm({ ...form, listingTitle: e.target.value })} maxLength={200} placeholder="Leave blank to use the catalog name" /><span className="listing-fee-preview">Shown on the full listing page; the catalog item stays unchanged.</span></label>}
        <label>Offer type<select className="input-night" value={form.type} onChange={e => { setForm({ ...form, type: e.target.value as ListingInput['type'] }); setShippingAccepted(false); }}><option value="sale">For sale</option><option value="trade">Trade</option><option value="both">Sale or trade</option></select></label>
        <ListingPhotoPicker photoIds={form.photoIds}
          onChange={patch => { setForm(current => ({ ...current, ...patch })); setError(''); }} onBusy={setPhotosBusy} />
        {form.type !== 'trade' ? <ListingSaleFields form={form} setForm={setForm as (f: ListingInput) => void} /> : <p className="listing-fee-preview">Trade-only listings have no checkout. Arrange trades respectfully with the other collector.</p>}
        <label>Condition<select className="input-night" required value={form.condition} onChange={e => setForm({ ...form, condition: e.target.value })} data-testid="select-listing-condition">
          <option value="">Choose condition</option>
          {listingConditionOptions.map(condition => <option key={condition} value={condition}>{condition}</option>)}
          {form.condition && !listingConditionOptions.includes(form.condition as typeof listingConditionOptions[number]) && <option value={form.condition}>Existing condition: {form.condition}</option>}
        </select></label>
        {form.productCategory === 'bucket' && <label>Lanyard<select className="input-night" value={lanyardIncluded ? 'included' : 'not-included'} onChange={e => setLanyardIncluded(e.target.value === 'included')} data-testid="select-listing-lanyard">
          <option value="included">Include</option>
          <option value="not-included">Not include</option>
        </select></label>}
        <label>Notes<textarea className="input-night" maxLength={2000} rows={4} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} placeholder="What should another collector know?" /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button-gold form-submit" data-testid="button-submit-listing" disabled={photosBusy || create.isPending || edit.isPending || needsShippingAcknowledgment(form.type, shippingAccepted)}>{photosBusy ? 'Uploading photos…' : create.isPending || edit.isPending ? 'Saving…' : editing ? 'Save & resubmit for review' : 'Submit for approval'}</button>
      </form>
    </section></div>}
  </>;
}

function Members({ initialView='directory' }: {initialView?:'directory'|'rankings'}) {
  const { data, isLoading, isError, refetch } = useGetMembers({ query: { queryKey: getGetMembersQueryKey(), refetchOnMount: 'always', refetchInterval: 30_000 } });
  const [search, setSearch] = useState('');
  const [view, setView] = useState<'directory' | 'rankings'>(initialView);
  useEffect(()=>setView(initialView),[initialView]);
  const results = data?.filter(m => m.name.toLowerCase().includes(search.toLowerCase())) || [];
  const tabs = <div className="shelf-tablist" role="tablist" aria-label="Collectors view">{([['directory', 'Directory'], ['rankings', 'Top Collectors']] as const).map(([k, l]) => <button key={k} type="button" role="tab" id={`members-tab-${k}`} aria-selected={view === k} aria-controls="members-panel" className={`shelf-tab ${view === k ? 'shelf-tab-active' : ''}`} onClick={() => setView(k)} data-testid={`tab-members-${k}`}>{l}</button>)}</div>;
  if (view === 'rankings') return <><TitleBlock eyebrow="COLLECTOR COMMUNITY" title="Top Collectors" desc="A friendly leaderboard of collectors who share their cabinets." />{tabs}<div id="members-panel" role="tabpanel" aria-labelledby="members-tab-rankings"><RankingsPanel /></div></>;
  return <><TitleBlock eyebrow="COLLECTOR COMMUNITY" title="Meet the collectors" desc="Open a collector's profile to browse their shared ISO / Wish List. Individual collections and contact details remain opt-in." />{tabs}<label className="search-field members-search"><Search size={18} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Find a collector by name" aria-label="Search collectors" /></label>{isLoading ? <LoadingState /> : isError ? <ErrorState retry={() => void refetch()} /> : results.length ? <div className="members-grid">{results.map(member => <Link href={`/members/${member.id}`} key={member.id} className="member-card surface"><div className="member-avatar">{member.name.split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase()}</div><div className="member-card-main"><h2 className="story">{member.name}</h2><p>{member.ownedCount} collected{member.wishlistCount !== null ? ` · ${member.wishlistCount} wished` : ''}</p></div><ArrowRight size={16} /></Link>)}</div> : <EmptyState title={data?.length ? 'No collector found' : 'No collectors yet'} detail={data?.length ? 'Try another name.' : 'Member profiles appear here after collectors complete account setup.'} icon={CircleUserRound} />}</>;
}

function RankingsPanel() {
  const { data, isLoading, isError, refetch } = useGetCollectorRankings({ query: { queryKey: getGetCollectorRankingsQueryKey(), refetchOnMount: 'always', staleTime: 60_000 } });
  return <CollectorRankingsView data={data} isLoading={isLoading} isError={isError} retry={() => void refetch()} />;
}

function MemberDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const { data, isLoading, isError, refetch } = useGetMember(id, { query: { enabled: !!id, queryKey: getGetMemberQueryKey(id), refetchOnMount: 'always', refetchInterval: 30_000 } });
  const { data: me } = useGetMyProfile({ query: { queryKey: getGetMyProfileQueryKey(), retry: false } });
  const sharedReferenceWishlist=useGetMemberReferenceWishlist(id,{query:{
    queryKey:getGetMemberReferenceWishlistQueryKey(id),
    enabled:!!data&&canViewWishlist(data.member,me?.id),refetchOnMount:'always',refetchInterval:30_000,
  }});
  if (isLoading) return <LoadingState />;
  if (isError || !data) return <ErrorState retry={() => void refetch()} />;
  return <>
    <Link href="/members" className="back-link"><ArrowLeft size={16} /> All collectors</Link>
    <section className="member-profile surface">
      <div className="member-avatar large-avatar">{data.member.name.split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase()}</div>
      <div><div className="eyebrow">COLLECTOR PROFILE</div><h1 className="story">{data.member.name}</h1>
        <div className="member-message-action"><MessageButton memberId={data.member.id} memberName={data.member.name} className="button-quiet" testId="button-message-member" /></div>
        <p>{data.member.ownedCount} collected{data.member.wishlistCount !== null ? ` · ${data.member.wishlistCount} wished` : ''} · {data.member.listingCount} listings</p>
        {(data.member.email || data.member.phone) && <div className="member-contact">{data.member.email && <a href={`mailto:${data.member.email}`}>{data.member.email}</a>}{data.member.phone && <a href={`tel:${data.member.phone}`}>{data.member.phone}</a>}</div>}
      </div>
    </section>
    <SellerFeedback key={data.member.id} sellerId={data.member.id} />
    <TitleBlock title={me?.id === data.member.id ? 'Your shelf' : 'Shared shelf'} desc="Wish lists are shared with members unless made private. Collection sharing is a separate choice." />
    <ProfileShelfTabs profileId={data.member.id} isOwn={me?.id === data.member.id}
      canViewCollection={canViewCollection(data.member, me?.id)} canViewWishlist={canViewWishlist(data.member, me?.id)}
      owned={data.shelf.owned} wishlist={data.shelf.wishlist} renderBucket={b => <BucketCard bucket={b} />}
      renderWishlistBucket={b=><><BucketCard bucket={b}/><SellToWishlist sellerId={me?.id??''} memberId={data.member.id} memberName={data.member.name} item={{kind:'bucket',id:b.id,name:b.name}}/></>}
      extraWishlistCount={sharedReferenceWishlist.data?.length??0}
      wishlistExtras={<>
        {sharedReferenceWishlist.isError&&<p role="alert">Other wish list items could not be loaded. <button onClick={()=>void sharedReferenceWishlist.refetch()}>Try again</button></p>}
        {sharedReferenceWishlist.isLoading&&sharedReferenceWishlist.isFetching&&<p role="status">Loading other wish list items…</p>}
        <MemberWishlistItems entries={sharedReferenceWishlist.data??[]} memberId={data.member.id} memberName={data.member.name} sellerId={me?.id??''}/>
      </>} />
    {canViewCollection(data.member, me?.id) && !(me && isReseller(me) && me.id !== data.member.id) && <MemberReferenceCollection memberId={data.member.id} />}
    <TitleBlock eyebrow="FOR SALE OR TRADE" title="Their listings" />
    {data.shelf.listings.length ? <div className="listing-grid">{data.shelf.listings.map(item => <article key={item.id} className="listing-card surface"><div className="listing-heading"><span className="listing-type">{item.type}</span><span className="listing-date">{new Date(item.createdAt).toLocaleDateString()}</span></div><h2 className="story">{listingDisplayTitle(item)}</h2><div className="listing-facts"><span>{item.condition}</span></div><ListingMoney item={item} isOwn={me?.id === item.memberId} />{item.notes && <p className="listing-notes">{item.notes}</p>}<div className="listing-controls"><MessageButton memberId={item.memberId} memberName={data.member.name} label="Message Seller" testId={`button-message-seller-${item.id}`} /></div></article>)}</div> : <EmptyState title="No active listings" detail="This collector has no pieces currently listed." icon={Bookmark} />}
  </>;
}

function Account() {
  const { data: profile, isLoading, isError, refetch } = useGetMyProfile();
  const save = useSaveMyProfile();
  const saveProfileMutation = save.mutate;
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: '', phone: '', memberType: '' as MemberType | '', shareCollection: true, wishlistPrivate: false, showContact: false, releaseEmails: true });
  const [message, setMessage] = useState('');
  const importedSignup = useRef(false);
  useEffect(() => { if (profile) setForm({ name: profile.name, phone: profile.phone, memberType: memberTypeChoice(profile.memberType), shareCollection: profile.shareCollection, wishlistPrivate: profile.wishlistPrivate, showContact: profile.showContact, releaseEmails: profile.releaseEmails }); }, [profile]);
  useEffect(() => {
    if (importedSignup.current) return;
    const pending = sessionStorage.getItem('collector-signup-profile');
    if (!pending) return;
    importedSignup.current = true;
    try {
      const submitted = JSON.parse(pending) as TradingAgreementInput & { name?: string; phone?: string; groupConfirmed?: boolean; memberType?: string };
      if (!submitted.name || !submitted.phone || !submitted.groupConfirmed || !validTradingAgreement(submitted)) return;
      const referralCode = storedReferralCode();
      saveProfileMutation({ data: { ...(referralCode ? { referralCode } : {}), name: submitted.name, phone: submitted.phone, memberType: memberTypeChoice(submitted.memberType) || undefined, groupConfirmed: true, shareCollection: true, showContact: false, releaseEmails: true, tradingPolicyAccepted: submitted.tradingPolicyAccepted, tradingPolicySignature: submitted.tradingPolicySignature, tradingPolicyVersion: submitted.tradingPolicyVersion, acceptedPolicyIds: submitted.acceptedPolicyIds } }, {
        onSuccess: () => { sessionStorage.removeItem('collector-signup-profile'); clearStoredReferralCode(); void qc.invalidateQueries({ queryKey: getGetMyProfileQueryKey() }); },
      });
    } catch { sessionStorage.removeItem('collector-signup-profile'); }
  }, [saveProfileMutation, qc]);
  if (isLoading) return <LoadingState />;
  if (isError || !profile) return <div><TitleBlock title="Your account" /><ErrorState retry={() => void refetch()} /><div className="auth-inline"><Link href="/sign-in">Sign in to manage your account</Link></div></div>;
  const saveProfile = (e: FormEvent) => { e.preventDefault(); setMessage(''); const data: ProfileInput = { ...form, memberType: form.memberType || undefined, groupConfirmed: true }; save.mutate({ data }, { onSuccess: () => { setMessage('Your settings have been saved.'); void qc.invalidateQueries({ queryKey: getGetMyProfileQueryKey() }); void qc.invalidateQueries({ queryKey: getGetMembersQueryKey() }); void qc.invalidateQueries({ queryKey: getGetMemberQueryKey(profile.id) }); }, onError: () => setMessage('We could not save those changes. Please try again.') }); };
  return <>
    <TitleBlock eyebrow="YOUR CORNER OF THE CABINET" title="Account & privacy" desc="Wishlists are shared with signed-in members by default. Manage wishlist privacy, collection sharing, and contact details separately." action={profile.isAdmin || isReseller(profile) ? <div className="collection-header-actions">{isReseller(profile) && <Link href="/reseller" className="button-quiet" data-testid="link-account-reseller"><Bookmark size={16} /> Reseller dashboard</Link>}{profile.isAdmin && <Link href="/admin" className="button-quiet"><ShieldCheck size={16} /> Owner dashboard</Link>}</div> : undefined} />
    <p className="privacy-reminder" data-testid="member-usage-notice"><LockKeyhole size={15} /> For service improvements, we record signed-in sessions, approximate time while the app is visible and focused, and visits to broad app features. Only the owner sees usage reports; message contents and specific bucket IDs are not tracked. Feedback ratings and comments you choose to submit are linked to your account and visible only to the owner. <Link href="/privacy">Privacy details</Link></p>
    <AccountMembership /><AccountNotifications /><MemberReferrals /><PayoutArea />
    <HomeScreenInstall key={profile.id} memberId={profile.id} permanent />
    <p><Link href="/welcome" className="text-link">App guide &amp; installation instructions <ArrowRight size={15} /></Link></p>
    <form className="account-form surface" onSubmit={saveProfile}>
      <div className="form-section-title"><CircleUserRound size={20} /><div><h2 className="story">Your details</h2><p>Joined {profile.joinedAt ? new Date(profile.joinedAt).toLocaleDateString() : 'recently'}</p></div></div>
      <label>Display name<input className="input-night" required minLength={1} maxLength={120} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
      <label>Email address<input className="input-night" value={profile.email} readOnly /></label>
      <MemberTypeField value={form.memberType} onChange={memberType => setForm({ ...form, memberType })} />
      <label>Phone number<input className="input-night" required minLength={5} maxLength={40} value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></label>
      <div className="gold-line" />
      <ToggleRow title="Email me about new releases" text="Get an email when a verified new park collectible appears in New Releases. On by default; sent to your sign-up email. You can turn it off any time." checked={form.releaseEmails} onChange={v => setForm({ ...form, releaseEmails: v })} />
      <ToggleRow title="Make my wishlist private" text="When on, other members cannot see your wishlist or its count. Off by default: shared with signed-in members only." checked={form.wishlistPrivate} onChange={v => setForm({ ...form, wishlistPrivate: v })} />
      <ToggleRow title="Make my collection private" text="Off by default: your collection is shared with signed-in members. Turn on to hide your owned buckets and remove yourself from shared rankings. Wishlist and contact privacy are separate." checked={!form.shareCollection} onChange={v => setForm({ ...form, shareCollection: !v })} />
      <ToggleRow title="Show my contact details" text="Allow members to see your email and phone number." checked={form.showContact} onChange={v => setForm({ ...form, showContact: v })} />
      <p className="privacy-reminder"><LockKeyhole size={15} /> Collections and wishlists are shared with signed-in members unless made private. Contact information stays hidden unless you opt in. Your name and owned total are visible to signed-in members. <Link href="/privacy">Read the Privacy Policy</Link></p>
      {message && <p className={message.startsWith('Your') ? 'success-message' : 'form-error'} role="status">{message}</p>}
      <button className="button-gold form-submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save preferences'}</button>
    </form>
    <AccountSecurity />
    <AccountDeletionHistory />
    <ContactSection />
  </>;
}

function ToggleRow({ title, text, checked, onChange }: { title: string; text: string; checked: boolean; onChange: (v: boolean) => void }) { return <label className="toggle-row"><span><strong>{title}</strong><small>{text}</small></span><input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} /><i aria-hidden="true" /></label>; }

function OwnerCatalogRoute() {
  const { data: me } = useGetMyProfile();
  return <OwnerCatalogPage ownerId={me?.id} />;
}

function OwnerMembersRoute() {
  const { data: me } = useGetMyProfile();
  return <OwnerMembersPage ownerId={me?.id} />;
}

function OwnerMarketplaceRoute() {
  const { data: me } = useGetMyProfile();
  return <OwnerMarketplacePage ownerId={me?.id} />;
}

function OwnerReportsRoute() {
  const { data: me } = useGetMyProfile();
  return <OwnerReportsPage ownerId={me?.id} />;
}

function Privacy() {
  return <><TitleBlock eyebrow="A PROMISE TO OUR COMMUNITY" title="Privacy Policy" desc="Your collector story belongs to you. These are the controls we put in your hands." /><div className="privacy-grid"><article className="privacy-card surface"><LockKeyhole /><h2 className="story">Your information stays yours</h2><p>We never sell or rent your personal information. If you opt in to new-release alerts, your sign-up email is processed by Resend, our transactional email provider, only to deliver those alerts. App access is free for every member. The only app fees are marketplace selling fees. If you buy or sell in the marketplace, Stripe, our payment processor, processes the payment and necessary billing details; this app never stores your card number. If you choose catalog photo matching, the photo you select is sent to OpenAI through Replit AI Integrations to suggest catalog items. If no catalog match is found, a short text description of the item is sent to Brave Search for web results; the photo itself is not sent to Brave. The app does not save the photo; avoid including faces or private information. The AI and search providers may process the request under their own policies. Web-found products are private review submissions until the owner approves them. Inside the signed-in member directory, all members can see your display name and total owned-bucket count. Collections and wishlists are shared with signed-in members by default, never with logged-out visitors. Turn on Make my wishlist private in Account &amp; privacy to hide your wishlist and its count from other members. Turn on Make my collection private to hide your individual owned buckets and remove yourself from shared rankings. Purchase details and memories remain private. Contact details remain hidden unless you opt in separately. To improve the app, we record the number of signed-in sessions, approximate time while the app is visible and focused, and visits to broad feature areas. These usage reports are visible only to the app owner. If you choose to submit an app rating or comments, they are linked to your member account, emailed to the app owner through Resend, and visible only to the app owner. We do not record message contents, bucket IDs, or the specific pages’ private data.</p></article><article className="privacy-card surface"><Heart /><h2 className="story">Community group</h2><p>Joining the Facebook group is a community expectation for new accounts. We ask for your confirmation, but cannot verify group membership.</p><a className="text-link" href={groupUrl} target="_blank" rel="noreferrer">Visit the group <ArrowRight size={15} /></a></article><article className="privacy-card surface"><ShieldCheck /><h2 className="story">Thoughtful trading</h2><p>Keep payment information private. Use care and your own judgment when arranging a sale or trade with another collector.</p></article></div><section className="privacy-deletion surface" id="account-deletion" data-testid="section-privacy-deletion"><h2 className="story">Account deletion</h2><p>You can request deletion of your account and associated data, with or without signing in, including after uninstalling the app. Nothing is deleted immediately: the owner contacts the email you supply to verify ownership, then deletes your profile and sign-in account, collections, wishlists, uploaded personal photos, private notes, app feedback, and usage data manually. Messages are removed subject to copies held by recipients and legal obligations. Order, payment, tax, security, and dispute records are retained only as required, and the response explains anything kept. A minimal record of the request is kept only to fulfill and document it. Target completion is within 30 days after identity verification; timing may vary for unresolved orders or legal obligations.</p><Link href="/delete-account" className="text-link" data-testid="link-privacy-delete-account">Request account deletion <ArrowRight size={15} /></Link></section><div className="privacy-cta"><p>Want to review your sharing choices?</p><Link href="/account" className="button-gold">Visit account settings</Link></div></>;
}

function SignupGate() {
  const [agreement, setAgreement] = useState<TradingAgreementInput>(() => {
    try { return JSON.parse(sessionStorage.getItem('collector-signup-profile') ?? '{}'); }
    catch { return {}; }
  });
  const [confirmed, setConfirmed] = useState(() => validTradingAgreement(agreement) && Boolean(safeGetSessionStorageItem('collector-signup-profile')));
  const [continueToClerk, setContinueToClerk] = useState(() => validTradingAgreement(agreement) && Boolean(safeGetSessionStorageItem('collector-signup-profile')));
  const [values, setValues] = useState(() => {
    try {
      const value = sessionStorage.getItem('collector-signup-profile');
      if (value) {
        const parsed = JSON.parse(value) as { name?: string; phone?: string; email?: string; memberType?: string };
        return { name: parsed.name || '', phone: parsed.phone || '', email: parsed.email || '', memberType: memberTypeChoice(parsed.memberType) };
      }
    } catch { sessionStorage.removeItem('collector-signup-profile'); }
    return { name: '', phone: '', email: '', memberType: '' as MemberType | '' };
  });
  const [error, setError] = useState('');
  const validate = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!confirmed) { setError('Please confirm before continuing.'); return; }
    if (!validTradingAgreement(agreement)) { setError('Please agree to the Terms & Conditions, including the Binding Arbitration Agreement and Class-Action Waiver.'); return; }
    if (values.name.trim().length < 1 || values.phone.trim().length < 5 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email) || !values.memberType) {
      setError('Enter your name, a valid email, a phone number, and your member type.');
      return;
    }
    sessionStorage.setItem('collector-signup-profile', JSON.stringify({
      ...values, tradingPolicyAccepted: agreement.tradingPolicyAccepted,
      tradingPolicySignature: agreement.tradingPolicySignature,
      tradingPolicyVersion: agreement.tradingPolicyVersion,
      acceptedPolicyIds: agreement.acceptedPolicyIds, groupConfirmed: true,
    }));
    setContinueToClerk(true);
  };
  return <><TitleBlock eyebrow="COME ON IN" title="Join the cabinet" desc="A welcoming corner for people who treasure the little keepsakes and the memories behind them." /><FreeAccessNote />{!continueToClerk ? <form className="auth-gate surface" onSubmit={validate}>
    <div className="group-gate"><div className="group-icon"><Star size={22} /></div><div><strong>First, join our collector group</strong><p>New accounts are for people in the Facebook community. Open the group to request membership; we cannot verify membership.</p><a className="button-quiet group-open" href={groupUrl} target="_blank" rel="noreferrer">Open the Facebook group <ArrowRight size={15} /></a></div></div>
    <label>Your name<input className="input-night" required minLength={1} maxLength={120} value={values.name} onChange={e => setValues({ ...values, name: e.target.value })} autoComplete="name" /></label>
    <label>Email address<input className="input-night" type="email" required value={values.email} onChange={e => setValues({ ...values, email: e.target.value })} autoComplete="email" /></label>
    <label>Phone number<input className="input-night" type="tel" required minLength={5} maxLength={40} value={values.phone} onChange={e => setValues({ ...values, phone: e.target.value })} autoComplete="tel" /></label>
    <MemberTypeField value={values.memberType} required onChange={memberType => setValues({ ...values, memberType })} />
    <label className="confirm-check"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /><span>I confirm that I am a member of the Facebook group. I understand The Park Collectors App cannot verify this.</span></label>
    {error && <p role="alert" className="form-error">{error}</p>}
    <TradingAgreement value={agreement} onChange={setAgreement} />
    <button className="button-gold form-submit" type="submit" disabled={!confirmed || !validTradingAgreement(agreement)}>Create Account <ArrowRight size={16} /></button>
    <p className="auth-footnote"><Link href="/privacy">Privacy Policy</Link> · Already have a place here? <Link href="/sign-in">Sign in</Link></p>
    </form> : <div className="clerk-auth-panel surface"><div className="gate-passed"><Check size={16} /> Confirmation recorded on this device; membership is not verified.</div><SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} initialValues={{ emailAddress: values.email }} /></div>}</>;
}

function SignInPage() {
  return <><TitleBlock eyebrow="WELCOME BACK" title="Your memories are waiting" desc="Sign in to return to your cabinet and your collector community." /><div className="clerk-auth-panel surface"><SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} /></div><p className="reviewer-entry">App store reviewer? <Link href="/review-sign-in" data-testid="link-review-sign-in">Use the review account sign-in</Link></p></>;
}

function HomeRedirect() {
  const { isSignedIn } = useUser();
  const {data:profile}=useGetMyProfile({query:{queryKey:getGetMyProfileQueryKey(),enabled:Boolean(isSignedIn),retry:false}});
  if (isSignedIn && safeGetSessionStorageItem('collector-signup-profile')) return <Redirect to="/account" />;
  return isSignedIn ? <MemberHome name={profile?.name}/> : <LandingPage />;
}
function ProtectedAccount({ children }: { children: ReactNode }) { return <><Show when="signed-in">{children}</Show><Show when="signed-out"><div className="signed-out-panel surface"><LockKeyhole /><h2 className="story">Your cabinet is just for you</h2><p>Sign in to keep your collection, wish list, and account settings close.</p><Link href="/sign-in" className="button-gold">Sign in to continue</Link></div></Show></>; }
function SharedMarketplaceListing({ id }: { id: string }) {
  return <Listings sharedListingId={id} />;
}
function RoutedErrorBoundary({ children }: { children: ReactNode }) { const [location] = useLocation(); return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>; }
function Page({ children }: { children: ReactNode }) { return <Shell><RoutedErrorBoundary><CollectorProfileGate>{children}</CollectorProfileGate></RoutedErrorBoundary></Shell>; }
function BrandedNotFound() { return <Page><div className="signed-out-panel surface"><Sparkles /><h1 className="story">A page not found</h1><p>That memory may have moved. The collector cabinet is still right here.</p><Link className="button-gold" href="/">Return to the catalog</Link></div></Page>; }

function OrdersRoute() { const { data: me } = useGetMyProfile(); return <OrdersPage meId={me?.id} isOwner={Boolean(me?.isAdmin)} />; }
function MarketplaceOffersPage() {
  return <>
    <TitleBlock eyebrow="THE COLLECTOR EXCHANGE" title="Marketplace offers" desc="Review offers and counteroffers sent to you or made by you. Choose an offer to accept, decline, counter, or check out." action={<Link href="/listings" className="button-quiet"><Bookmark size={15} />Browse marketplace</Link>} />
    <MarketplaceOffersPanel />
  </>;
}
function NotificationsRoute() {
  const { data: me } = useGetMyProfile();
  const { user } = useUser();
  const memberId = me?.id === user?.id ? user?.id : undefined;
  return <NotificationsPage key={memberId ?? 'signed-out'} memberId={memberId} />;
}

function ScrollToTop() {
  const [location] = useLocation();
  useEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => { window.history.scrollRestoration = previous; };
  }, []);
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [location]);
  return null;
}

function Router() {
  return <><ScrollToTop /><Suspense fallback={<div className="signed-out-panel surface" role="status" data-testid="status-route-loading">Loading this page…</div>}><Switch>
    <Route path="/sign-in/*?"><Page><SignInPage /></Page></Route>
    <Route path="/sign-up/*?"><Page><SignupGate /></Page></Route>
    <Route path="/catalog/buckets"><Page><ProtectedAccount><Catalog /></ProtectedAccount></Page></Route>
    <Route path="/catalog/:category/:itemId">{params => <Page><ProtectedAccount><ReferenceItemDetail category={params.category} itemId={params.itemId} /></ProtectedAccount></Page>}</Route>
    <Route path="/catalog/:category">{params => <Page><ProtectedAccount><CatalogCategoryPage category={params.category} /></ProtectedAccount></Page>}</Route>
    <Route path="/catalog"><Page><ProtectedAccount><CatalogChooser /></ProtectedAccount></Page></Route>
    <Route path="/"><Page><HomeRedirect /></Page></Route>
    <Route path="/bucket/:id"><Page><BucketDetail /></Page></Route>
    <Route path="/collection"><Page><ProtectedAccount><Collection /></ProtectedAccount></Page></Route>
    <Route path="/collection/:category">{params => <Page><ProtectedAccount><ReferenceCollectionPage category={params.category} /></ProtectedAccount></Page>}</Route>
    <Route path="/wishlist/:category">{params => <Page><ProtectedAccount><ReferenceWishlistPage category={params.category} /></ProtectedAccount></Page>}</Route>
    <Route path="/wishlist"><Page><ProtectedAccount><Collection wishlist /></ProtectedAccount></Page></Route>
    <Route path="/listings"><Page><Listings /></Page></Route>
    <Route path="/offers"><Page><ProtectedAccount><MarketplaceOffersPage /></ProtectedAccount></Page></Route>
    <Route path="/my-listings"><Page><ProtectedAccount><Listings ownOnly /></ProtectedAccount></Page></Route>
    <Route path="/listings/:id">{params => <Page><SharedMarketplaceListing id={params.id} /></Page>}</Route>
    <Route path="/reseller-rankings"><Page><ProtectedAccount><ResellerRankingsPage /></ProtectedAccount></Page></Route>
    <Route path="/reseller"><Page><ProtectedAccount><Listings resellerDashboard /></ProtectedAccount></Page></Route>
    <Route path="/releases"><Page><Releases /></Page></Route>
    <Route path="/messages/:id">{params => <Page><ProtectedAccount><MessagesPage conversationId={params.id} /></ProtectedAccount></Page>}</Route>
    <Route path="/messages"><Page><ProtectedAccount><MessagesPage /></ProtectedAccount></Page></Route>
    <Route path="/members/:id"><Page><MemberDetailPage /></Page></Route>
    <Route path="/members"><Page><Members /></Page></Route>
    <Route path="/leaderboard"><Page><ProtectedAccount><Members initialView="rankings"/></ProtectedAccount></Page></Route>
    <Route path="/review-sign-in"><Shell><RoutedErrorBoundary><ReviewerSignInPage /></RoutedErrorBoundary></Shell></Route>
    <Route path="/delete-account"><Shell><RoutedErrorBoundary><AccountDeletionPage /></RoutedErrorBoundary></Shell></Route>
    <Route path="/privacy"><Page><Privacy /></Page></Route>
    <Route path="/terms"><Page><MembershipTermsPage /></Page></Route>
    <Route path="/welcome"><Page><WelcomeGuidePage /></Page></Route>
    <Route path="/contact"><Redirect to="/account" /></Route>
    <Route path="/release-requests"><Page><ProtectedAccount><ReleaseRequestsPage /></ProtectedAccount></Page></Route>
    <Route path="/orders"><Page><ProtectedAccount><OrdersRoute /></ProtectedAccount></Page></Route>
    <Route path="/guest-order"><Page><GuestMarketplaceOrderPage /></Page></Route>
    <Route path="/notifications"><Page><ProtectedAccount><NotificationsRoute /></ProtectedAccount></Page></Route>
    <Route path="/support"><Page><ProtectedAccount><SupportPage /></ProtectedAccount></Page></Route>
    <Route path="/account"><Page><ProtectedAccount><Account /></ProtectedAccount></Page></Route>
    <Route path="/admin/support"><Page><ProtectedAccount><OwnerSupportPage /></ProtectedAccount></Page></Route>
    <Route path="/admin/referrals"><Page><ProtectedAccount><OwnerReferralsPage /></ProtectedAccount></Page></Route>
    <Route path="/admin/catalog"><Page><ProtectedAccount><OwnerCatalogRoute /></ProtectedAccount></Page></Route>
    <Route path="/admin/members"><Page><ProtectedAccount><OwnerMembersRoute /></ProtectedAccount></Page></Route>
    <Route path="/admin/marketplace"><Page><ProtectedAccount><OwnerMarketplaceRoute /></ProtectedAccount></Page></Route>
    <Route path="/admin/reports"><Page><ProtectedAccount><OwnerReportsRoute /></ProtectedAccount></Page></Route>
    <Route path="/admin/site"><Page><ProtectedAccount><OwnerSitePage /></ProtectedAccount></Page></Route>
    <Route path="/admin"><Page><ProtectedAccount><OwnerDashboardOverview /></ProtectedAccount></Page></Route>
    <Route component={BrandedNotFound} />
  </Switch></Suspense></>;
}

function SessionQueries() {
  const { isLoaded, user } = useUser();
  const [, setLocation] = useLocation();
  const identity = isLoaded ? user?.id ?? 'signed-out' : 'loading';
  // Never reuse one collector's cached profile, shelf, or admin data for another.
  const client = useMemo(() => {
    let created: QueryClient | null = null;
      const onTermsAcceptanceRequired = (error: unknown) => {
      if (apiFailure(error).data?.code === 'TERMS_ACCEPTANCE_REQUIRED') void created?.invalidateQueries({ queryKey: getGetMyTermsAgreementQueryKey() });
    };
    created = new QueryClient({
    queryCache: new QueryCache({ onError: onTermsAcceptanceRequired }),
    defaultOptions: {
      mutations: {
        onError: error => {
          const failure = apiFailure(error);
          onTermsAcceptanceRequired(error);
          toast({
            variant: 'destructive',
            title: 'Your change could not be saved',
            description: failure.data?.error ?? 'Please try again. The app has not confirmed a saved change.',
          });
          if (failure.status === 401) setLocation('/sign-in');
          if (failure.status === 403 && failure.data?.error === 'Complete your collector profile first.') setLocation('/account');
        },
      },
    },
  });
    return created;
  }, [identity, setLocation]);
  useEffect(() => () => client.clear(), [client]);
  return <QueryClientProvider key={identity} client={client}><TooltipProvider><ReferralCodeCapture /><PushOwnerSync identity={identity} /><MemberUsageTracker /><AppFeedbackPrompt /><Router /><TriviaTuesdayGate /><FigmentReleasePopup /><Toaster /></TooltipProvider></QueryClientProvider>;
}

function ReferralCodeCapture() {
  useEffect(() => {
    persistReferralCodeFromSearch(window.location.search);
  }, []);
  return null;
}

function ClerkProviderWithRoutes() {
  const [, setLocation] = useLocation();
  if (!clerkPubKey) throw new Error('Missing VITE_CLERK_PUBLISHABLE_KEY.');
  return <ClerkProvider publishableKey={clerkPubKey} proxyUrl={clerkProxyUrl} appearance={clerkAppearance} signInUrl={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} localization={{ signIn: { start: { title: 'Welcome back', subtitle: 'Your collector cabinet is waiting.' } }, signUp: { start: { title: 'Create your account', subtitle: 'A little place for your park-day memories.' } } }} routerPush={to => setLocation(stripBase(to))} routerReplace={to => setLocation(stripBase(to), { replace: true })}><SessionQueries /></ClerkProvider>;
}

function App() {
  return <WouterRouter base={basePath}><ClerkProviderWithRoutes /></WouterRouter>;
}
export default App;
