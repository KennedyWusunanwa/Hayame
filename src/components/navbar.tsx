"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import * as Popover from "@radix-ui/react-popover";
import {
  CarFront,
  ChevronDown,
  CirclePlus,
  Compass,
  Gauge,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  MessageCircle,
  Newspaper,
  Smartphone,
  ArrowRight,
  X,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { siteFlags } from "@/lib/site-flags";
import { useMessaging } from "@/components/messages/messaging-provider";
import { SeasonalGarland } from "@/components/seasonal/seasonal-decor";

// The bar stays short: the logo is the way home, and Contact lives in the
// footer and the phone menu.
const mainLinks: { href: string; label: string; icon: LucideIcon; enabled?: boolean }[] = [
  { href: "/explore", label: "Explore", icon: Compass },
  { href: "/prices", label: "Prices", icon: Gauge, enabled: siteFlags.marketing.pricesPage },
  { href: "/blog", label: "Blog", icon: Newspaper, enabled: siteFlags.marketing.blogPage },
  { href: "/download", label: "Get the app", icon: Smartphone },
  { href: "/contact", label: "Contact", icon: LifeBuoy },
].filter((link) => link.enabled ?? true);

function initials(name: string) {
  const parts = name.replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "H";
}

/** The member's own profile picture, or their initials if there is none (or it fails to load). */
function Avatar({ src, name, className }: { src: string | null; name: string; className: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#0A2B54] font-bold text-white ${className}`}
    >
      {src && !failed ? (
        // Profile pictures come from storage at any size, so a plain image.
        <img src={src} alt="" className="h-full w-full object-cover" onError={() => setFailed(true)} />
      ) : (
        initials(name)
      )}
    </span>
  );
}

function CountBadge({ count, className = "" }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span
      className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-brand px-1 text-[11px] font-semibold text-white ${className}`}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

const PROMO_KEY = "hayame-host-promo-closed";

async function signOut() {
  const supabase = createSupabaseBrowserClient();
  await supabase.auth.signOut();
  window.location.href = "/";
}

export function Navbar() {
  const pathname = usePathname();
  const [userName, setUserName] = useState<string | null>(null);
  const [userAvatar, setUserAvatar] = useState<string | null>(null);
  const [isHost, setIsHost] = useState(false);
  const [hostStatus, setHostStatus] = useState<
    "pending" | "approved" | "rejected" | null
  >(null);
  const [hostBookingAlertCount, setHostBookingAlertCount] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);
  // The "list your car" bar: only for people who aren't hosts, closable, and
  // kept closed in this browser. Hidden until we know who is signed in.
  const [userChecked, setUserChecked] = useState(false);
  const [promoClosed, setPromoClosed] = useState(true);
  useEffect(() => {
    try {
      setPromoClosed(localStorage.getItem(PROMO_KEY) === "1");
    } catch {
      setPromoClosed(false);
    }
  }, []);
  const closePromo = () => {
    setPromoClosed(true);
    try {
      localStorage.setItem(PROMO_KEY, "1");
    } catch {}
  };
  const { unreadCount } = useMessaging();

  const supabaseRef = useRef<ReturnType<
    typeof createSupabaseBrowserClient
  > | null>(null);

  const loadUser = useCallback(async () => {
    try {
      const supabase = supabaseRef.current ?? createSupabaseBrowserClient();
      supabaseRef.current = supabase;
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) {
        setUserName(null);
        setUserAvatar(null);
        setIsHost(false);
        setHostStatus(null);
        setHostBookingAlertCount(0);
        return;
      }
      const { data: profile } = await (supabase as any)
        .from("profiles")
        .select("full_name, first_name, last_name, avatar_url")
        .eq("id", user.id)
        .maybeSingle();
      const p = (profile ?? {}) as {
        full_name?: string | null;
        first_name?: string | null;
        last_name?: string | null;
        avatar_url?: string | null;
      };
      const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
      const clean = (value: unknown) => {
        const text = typeof value === "string" ? value.trim() : "";
        return text && !text.includes("@") ? text : "";
      };
      // A real name first; never the email address.
      const name =
        clean(p.full_name) ||
        clean([p.first_name, p.last_name].filter(Boolean).join(" ")) ||
        clean(meta.full_name) ||
        clean(meta.name) ||
        clean(meta.username) ||
        "My account";
      setUserName(name);
      const avatar = String(p.avatar_url ?? meta.avatar_url ?? meta.picture ?? "").trim();
      setUserAvatar(/^https:\/\//.test(avatar) ? avatar : null);
      const res = await fetch("/api/host-status", { cache: "no-store" });
      if (res.ok) {
        const payload = (await res.json()) as {
          is_host?: boolean;
          status?: string | null;
        };
        const approvedHost = Boolean(payload.is_host);
        setIsHost(approvedHost);
        setHostStatus(
          approvedHost ? "approved" : ((payload.status as any) ?? null),
        );
        if (approvedHost) {
          const bookingsRes = await fetch("/api/bookings", {
            cache: "no-store",
          });
          if (bookingsRes.ok) {
            const bookingsPayload = (await bookingsRes.json()) as {
              data?: Array<{
                role?: string;
                status?: string | null;
                payment_status?: string | null;
              }>;
            };
            const ownerAlerts = (bookingsPayload.data ?? []).filter(
              (booking) => {
                const role = String(booking.role ?? "");
                const status = String(booking.status ?? "");
                const paymentStatus = String(booking.payment_status ?? "");
                const isOwnerBooking = role.includes("owner");
                return (
                  isOwnerBooking &&
                  status === "awaiting_host" &&
                  paymentStatus === "paid"
                );
              },
            ).length;
            setHostBookingAlertCount(ownerAlerts);
          } else {
            setHostBookingAlertCount(0);
          }
        } else {
          setHostBookingAlertCount(0);
        }
      } else {
        setIsHost(false);
        setHostStatus(null);
        setHostBookingAlertCount(0);
      }
    } catch {
      setUserName(null);
      setIsHost(false);
      setHostStatus(null);
      setHostBookingAlertCount(0);
    } finally {
      setUserChecked(true);
    }
  }, []);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    supabaseRef.current = supabase;
    loadUser();
    const { data: listener } = supabase.auth.onAuthStateChange(() => {
      loadUser();
    });
    return () => {
      listener?.subscription.unsubscribe();
    };
  }, [loadUser]);

  useEffect(() => {
    loadUser();
  }, [loadUser, pathname]);

  useEffect(() => {
    const onBookingsUpdated = () => {
      loadUser();
    };
    window.addEventListener("bookings:updated", onBookingsUpdated);
    return () => {
      window.removeEventListener("bookings:updated", onBookingsUpdated);
    };
  }, [loadUser]);

  const isActivePrefix = (href: string) => {
    const path = (pathname || "/").replace(/\/$/, "") || "/";
    return path === href || path.startsWith(`${href}/`);
  };
  const hostLink = isHost
    ? { href: "/host", label: "Host dashboard", icon: Gauge }
    : {
        href: "/become-host",
        label: hostStatus === "pending" ? "Application pending" : "Become a host",
        icon: CarFront,
      };
  const desktopLinks = [mainLinks[0], hostLink, ...mainLinks.slice(1)].filter(Boolean);
  const accountItems: { href: string; label: string; icon: LucideIcon; count?: number }[] = userName
    ? [
        { href: "/dashboard", label: "My trips & account", icon: LayoutDashboard },
        ...(isHost
          ? [
              { href: "/host", label: "Host dashboard", icon: Gauge, count: hostBookingAlertCount },
              { href: "/host/cars/new", label: "List a car", icon: CirclePlus },
            ]
          : [
              {
                href: "/become-host",
                label: hostStatus === "pending" ? "Application pending" : "Become a host",
                icon: CarFront,
              },
            ]),
        { href: "/messages", label: "Messages", icon: MessageCircle, count: unreadCount },
      ]
    : [];
  const firstName = (userName ?? "").replace(/@.*/, "").split(/\s+/)[0] ?? "";
  const roleLabel = isHost ? "Host" : hostStatus === "pending" ? "Host application pending" : "Renter";

  return (
    <header className="sticky top-0 z-30 border-b border-border/70 bg-white/95 backdrop-blur-md">
      {userChecked && !isHost && !promoClosed ? (
        <div className="border-b border-sky-100 bg-sky-50">
          <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-1.5 sm:px-6">
            <Link
              href="/become-host"
              className="flex min-w-0 flex-1 items-center justify-center gap-2 text-[0.8rem] font-semibold text-sky-900 hover:text-brand sm:text-sm"
            >
              <span className="truncate">
                {hostStatus === "pending" ? (
                  "Your host application is being reviewed"
                ) : (
                  <>
                    <span className="hidden sm:inline">Join Hayame hosts already earning from their cars</span>
                    <span className="sm:hidden">Earn from your car on Hayame</span>
                  </>
                )}
              </span>
              {hostStatus === "pending" ? null : (
                <span className="inline-flex shrink-0 items-center gap-1 text-brand">
                  <span className="hidden sm:inline">Apply to list your car</span>
                  <span className="sm:hidden">Apply</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </span>
              )}
            </Link>
            <button
              type="button"
              onClick={closePromo}
              aria-label="Close"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sky-900/70 transition hover:bg-sky-100 hover:text-sky-900"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6 lg:h-[72px]">
        <Link href="/" className="shrink-0" aria-label="Hayame home">
          <Image
            src="/logo.png"
            alt="Hayame"
            width={400}
            height={140}
            priority
            className="h-10 w-auto object-contain lg:h-11"
          />
        </Link>

        <nav className="mx-auto hidden items-center gap-1 lg:flex" aria-label="Main">
          {desktopLinks.map((link) => {
            const active = isActivePrefix(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`relative inline-flex items-center gap-2 rounded-full px-4 py-2 text-[0.94rem] font-semibold transition-colors ${
                  active ? "bg-brand/10 text-brand" : "text-gray-700 hover:bg-gray-100 hover:text-[#0A2B54]"
                }`}
              >
                {link.label}
                {link.href === "/host" ? <CountBadge count={hostBookingAlertCount} /> : null}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2 lg:ml-0">
          {userName ? (
            <>
              <Link
                href="/messages"
                className="relative flex h-10 w-10 items-center justify-center rounded-full text-gray-700 transition hover:bg-gray-100 hover:text-brand"
                aria-label={unreadCount > 0 ? `Messages, ${unreadCount} unread` : "Messages"}
              >
                <MessageCircle className="h-5 w-5" />
                <CountBadge count={unreadCount} className="absolute -right-0.5 -top-0.5" />
              </Link>
              <Popover.Root>
                <Popover.Trigger asChild>
                  <button
                    type="button"
                    className="hidden items-center gap-2 rounded-full border border-border py-1 pl-1 pr-3 transition hover:border-brand/40 hover:bg-gray-50 lg:inline-flex"
                    aria-label="Your account"
                  >
                    <span className="relative">
                      <Avatar src={userAvatar} name={userName} className="h-8 w-8 text-xs" />
                      {hostBookingAlertCount > 0 ? (
                        <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-brand ring-2 ring-white" />
                      ) : null}
                    </span>
                    <span className="max-w-[7.5rem] truncate text-sm font-semibold text-gray-800">{firstName}</span>
                    <ChevronDown className="h-4 w-4 text-gray-500" aria-hidden="true" />
                  </button>
                </Popover.Trigger>
                <Popover.Portal>
                  <Popover.Content
                    align="end"
                    sideOffset={10}
                    className="z-50 w-72 rounded-2xl border border-border/80 bg-white p-2 shadow-[0_24px_48px_-20px_rgba(10,43,84,0.35)]"
                  >
                    <div className="flex items-center gap-3 px-3 pb-3 pt-2">
                      <Avatar src={userAvatar} name={userName} className="h-10 w-10 text-sm" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[#0A2B54]">{userName}</p>
                        <p className="text-xs text-gray-500">{roleLabel}</p>
                      </div>
                    </div>
                    <div className="border-t border-border/70 pt-1">
                      {accountItems.map((item) => (
                        <Popover.Close asChild key={item.href}>
                          <Link
                            href={item.href}
                            className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 hover:text-[#0A2B54]"
                          >
                            <item.icon className="h-4 w-4 text-gray-500" aria-hidden="true" />
                            <span className="flex-1">{item.label}</span>
                            <CountBadge count={item.count ?? 0} />
                          </Link>
                        </Popover.Close>
                      ))}
                    </div>
                    <div className="mt-1 border-t border-border/70 pt-1">
                      <button
                        type="button"
                        onClick={signOut}
                        className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-red-50 hover:text-red-700"
                      >
                        <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
                      </button>
                    </div>
                  </Popover.Content>
                </Popover.Portal>
              </Popover.Root>
            </>
          ) : (
            <>
              <Link
                href="/auth/login"
                className="hidden rounded-full px-4 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-100 hover:text-[#0A2B54] sm:inline-flex"
              >
                Log in
              </Link>
              <Link
                href="/auth/signup"
                className="inline-flex h-10 items-center rounded-full bg-brand px-5 text-sm font-semibold text-white shadow-sm transition hover:brightness-110"
              >
                Sign up
              </Link>
            </>
          )}

          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <button
                type="button"
                className="flex h-10 w-10 items-center justify-center rounded-full text-gray-900 transition hover:bg-gray-100 lg:hidden"
                aria-label="Open menu"
              >
                <Menu className="h-6 w-6" aria-hidden="true" />
              </button>
            </SheetTrigger>
            <SheetContent side="right" className="flex w-full max-w-sm flex-col bg-white p-0 text-gray-900">
              <SheetHeader className="flex flex-row items-center justify-between border-b border-border/70 px-5 py-3 text-left">
                <SheetTitle className="sr-only">Menu</SheetTitle>
                <Image src="/logo.png" alt="Hayame" width={400} height={140} className="h-9 w-auto object-contain" />
                <SheetClose asChild>
                  <button
                    type="button"
                    aria-label="Close menu"
                    className="flex h-10 w-10 items-center justify-center rounded-full text-gray-700 transition hover:bg-gray-100"
                  >
                    <X className="h-5 w-5" aria-hidden="true" />
                  </button>
                </SheetClose>
              </SheetHeader>

              <div className="flex-1 overflow-y-auto px-3 py-4">
                {userName ? (
                  <div className="mb-4 flex items-center gap-3 rounded-2xl bg-[#F0F6FC] px-4 py-3">
                    <Avatar src={userAvatar} name={userName} className="h-11 w-11 text-sm" />
                    <div className="min-w-0">
                      <p className="truncate font-bold text-[#0A2B54]">{userName}</p>
                      <p className="text-xs text-gray-500">{roleLabel}</p>
                    </div>
                  </div>
                ) : null}

                <nav aria-label="Main" className="space-y-0.5">
                  {[mainLinks[0], hostLink, ...mainLinks.slice(1)]
                    .filter(Boolean)
                    .map((link) => {
                      const active = isActivePrefix(link.href);
                      return (
                        <SheetClose asChild key={link.href}>
                          <Link
                            href={link.href}
                            className={`flex items-center gap-3.5 rounded-xl px-4 py-3 text-[1.02rem] font-semibold transition ${
                              active ? "bg-brand/10 text-brand" : "text-gray-800 hover:bg-gray-50"
                            }`}
                          >
                            <link.icon className={`h-5 w-5 ${active ? "text-brand" : "text-gray-500"}`} aria-hidden="true" />
                            <span className="flex-1">{link.label}</span>
                            {link.href === "/host" ? <CountBadge count={hostBookingAlertCount} /> : null}
                          </Link>
                        </SheetClose>
                      );
                    })}
                </nav>

                {userName ? (
                  <div className="mt-4 space-y-0.5 border-t border-border/70 pt-4">
                    <p className="px-4 pb-1 text-xs font-bold uppercase tracking-[0.14em] text-gray-400">Your account</p>
                    {accountItems
                      .filter((item) => item.href !== "/host" && item.href !== "/become-host")
                      .map((item) => (
                        <SheetClose asChild key={item.href}>
                          <Link
                            href={item.href}
                            className="flex items-center gap-3.5 rounded-xl px-4 py-3 text-[1.02rem] font-semibold text-gray-800 transition hover:bg-gray-50"
                          >
                            <item.icon className="h-5 w-5 text-gray-500" aria-hidden="true" />
                            <span className="flex-1">{item.label}</span>
                            <CountBadge count={item.count ?? 0} />
                          </Link>
                        </SheetClose>
                      ))}
                  </div>
                ) : null}
              </div>

              <div className="border-t border-border/70 p-4">
                {userName ? (
                  <button
                    type="button"
                    onClick={signOut}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-border font-semibold text-gray-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
                  </button>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <SheetClose asChild>
                      <Link
                        href="/auth/login"
                        className="flex h-12 items-center justify-center rounded-xl border border-border font-semibold text-gray-800 transition hover:bg-gray-50"
                      >
                        Log in
                      </Link>
                    </SheetClose>
                    <SheetClose asChild>
                      <Link
                        href="/auth/signup"
                        className="flex h-12 items-center justify-center rounded-xl bg-brand font-semibold text-white transition hover:brightness-110"
                      >
                        Sign up
                      </Link>
                    </SheetClose>
                  </div>
                )}
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
      <SeasonalGarland />
    </header>
  );
}
