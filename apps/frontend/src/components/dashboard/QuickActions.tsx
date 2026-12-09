import {
  Plus,
  User,
  Heart,
  Home,
  LayoutDashboard,
  FileText,
  Users,
  Building2,
  Zap,
  Bell,
} from 'lucide-react';
import Link from 'next/link';
import { CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { DashboardGlassCard as Card } from './ui/DashboardGlassCard';

type Action = {
  title: string;
  description: string;
  icon: typeof Plus;
  route: string;
};

const GUEST_ACTIONS: Action[] = [
  {
    title: 'New Booking',
    description: 'Start a new apartment booking',
    icon: Plus,
    route: '/dashboard/guest',
  },
  {
    title: 'My Profile',
    description: 'Update your profile',
    icon: User,
    route: '/dashboard/profile',
  },
  {
    title: 'My Favorites',
    description: 'View saved apartments',
    icon: Heart,
    route: '/dashboard/favorites',
  },
];

const HOST_ACTIONS: Action[] = [
  {
    title: 'Add Property',
    description: 'List a new apartment',
    icon: Plus,
    route: '/dashboard/apartments/new',
  },
  {
    title: 'My Apartments',
    description: 'View and manage your listings',
    icon: Home,
    route: '/dashboard/apartments',
  },
  {
    title: 'Escrow Dashboard',
    description: 'View active escrow transactions',
    icon: LayoutDashboard,
    route: '/dashboard/escrow-dashboard',
  },
];

const ADMIN_ACTIONS: Action[] = [
  {
    title: 'All Escrows',
    description: 'View all escrow transactions',
    icon: FileText,
    route: '/dashboard/escrow',
  },
  {
    title: 'User Management',
    description: 'Manage platform users',
    icon: Users,
    route: '/dashboard/users',
  },
  {
    title: 'Rent Listings',
    description: 'Browse all apartment listings',
    icon: Building2,
    route: '/rent',
  },
];

const NOTIFICATIONS_ACTION: Action = {
  title: 'Notifications',
  description: 'View your notifications',
  icon: Bell,
  route: '/dashboard/notifications',
};

interface QuickActionsProps {
  userRole: 'guest' | 'hotel' | 'admin';
}

function ActionLink({ action }: { action: Action }) {
  return (
    <Link
      href={action.route}
      className={cn(
        'flex w-full items-center gap-3 rounded-lg border border-border px-4 py-3 text-left hover:bg-accent',
        'transition-shadow duration-150 hover:shadow-sm motion-safe:hover:-translate-y-0.5',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
      )}
    >
      <span className="shrink-0 rounded-md bg-primary/10 p-1.5 text-primary dark:bg-primary/20">
        <action.icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-foreground">{action.title}</span>
        <span className="block truncate text-xs text-muted-foreground">{action.description}</span>
      </span>
    </Link>
  );
}

export function QuickActions({ userRole }: QuickActionsProps) {
  const actions =
    userRole === 'guest'
      ? GUEST_ACTIONS
      : userRole === 'hotel'
        ? HOST_ACTIONS
        : ADMIN_ACTIONS;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg font-semibold">
          <Zap className="h-5 w-5 text-primary" aria-hidden="true" />
          Quick Actions
        </CardTitle>
      </CardHeader>
      <CardContent>
        <nav aria-label="Quick actions" className="grid gap-2">
          {[...actions, NOTIFICATIONS_ACTION].map((action) => (
            <ActionLink key={action.route} action={action} />
          ))}
        </nav>
      </CardContent>
    </Card>
  );
}
