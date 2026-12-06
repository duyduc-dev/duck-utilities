import { createFileRoute } from '@tanstack/react-router'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { UsersIcon, CurrencyDollarSimpleIcon, ShoppingCartIcon, TrendUpIcon, UserIcon, PlusIcon, UserPlusIcon, FileTextIcon, GearIcon } from '@phosphor-icons/react'

export const Route = createFileRoute('/_main/')({
  component: () => (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-muted-foreground">Welcome to your dashboard</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Total Users" value="2,543" change="+12%" icon="users" />
        <StatCard title="Revenue" value="$48,352" change="+8%" icon="dollar" />
        <StatCard title="Orders" value="1,234" change="-2%" icon="cart" />
        <StatCard title="Conversion" value="3.24%" change="+0.5%" icon="trending" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Recent Activity</CardTitle>
            <CardDescription>Latest updates from your team</CardDescription>
          </CardHeader>
          <CardContent>
            <ActivityFeed />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Quick Actions</CardTitle>
            <CardDescription>Common tasks and shortcuts</CardDescription>
          </CardHeader>
          <CardContent>
            <QuickActions />
          </CardContent>
        </Card>
      </div>
    </div>
  ),
})

function StatCard({ title, value, change, icon }: { title: string; value: string; change: string; icon: string }) {
  const IconMap: Record<string, React.ComponentType> = {
    users: () => <UsersIcon className="h-5 w-5" />,
    dollar: () => <CurrencyDollarSimpleIcon className="h-5 w-5" />,
    cart: () => <ShoppingCartIcon className="h-5 w-5" />,
    trending: () => <TrendUpIcon className="h-5 w-5" />,
  }
  const Icon = IconMap[icon] || (() => <UsersIcon className="h-5 w-5" />)

  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-muted-foreground">{title}</p>
            <p className="text-2xl font-bold">{value}</p>
          </div>
          <div className="p-2 bg-primary/10 rounded-lg text-primary">
            <Icon />
          </div>
        </div>
        <p className="mt-2 text-xs text-green-600">{change} from last month</p>
      </CardContent>
    </Card>
  )
}

function ActivityFeed() {
  const activities = [
    { user: 'John Doe', action: 'created a new project', time: '2 min ago' },
    { user: 'Jane Smith', action: 'updated the database', time: '15 min ago' },
    { user: 'Bob Wilson', action: 'deployed to production', time: '1 hour ago' },
    { user: 'Alice Brown', action: 'merged pull request #234', time: '3 hours ago' },
  ]

  return (
    <div className="space-y-4">
      {activities.map((activity, index) => (
        <div key={index} className="flex items-center gap-3 text-sm">
          <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
            <UserIcon className="h-4 w-4 text-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-medium text-foreground truncate">{activity.user}</p>
            <p className="text-muted-foreground truncate">{activity.action}</p>
          </div>
          <span className="text-xs text-muted-foreground whitespace-nowrap">{activity.time}</span>
        </div>
      ))}
    </div>
  )
}

function QuickActions() {
  const actions = [
    { label: 'New Project', href: '/', icon: PlusIcon },
    { label: 'Add User', href: '/', icon: UserPlusIcon },
    { label: 'View Reports', href: '/', icon: FileTextIcon },
    { label: 'Settings', href: '/settings', icon: GearIcon },
  ]

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {actions.map((action) => (
        <a
          key={action.label}
          href={action.href}
          className="flex items-center gap-2 p-3 rounded-lg border hover:bg-accent transition-colors"
        >
          <action.icon className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-medium">{action.label}</span>
        </a>
      ))}
    </div>
  )
}