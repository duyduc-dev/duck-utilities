import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card'

export default function HomePage() {
  return (
    <div className="min-h-screen bg-background p-8">
      <div className="max-w-2xl mx-auto space-y-8">
        <div className="text-center space-y-2">
          <h1 className="text-4xl font-bold tracking-tight">DuckUtils FE</h1>
          <p className="text-muted-foreground">
            React + TypeScript + Vite + TailwindCSS v4 + @base-ui/react + React Compiler
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Welcome to DuckUtils</CardTitle>
            <CardDescription>
              A modern frontend setup with all the tools you need
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" placeholder="you@example.com" type="email" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input id="password" placeholder="••••••••" type="password" />
            </div>
          </CardContent>
          <CardFooter className="flex justify-end gap-2">
            <Button variant="outline">Cancel</Button>
            <Button>Sign In</Button>
          </CardFooter>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Tech Stack</CardTitle>
            <CardDescription>Modern tools for productive development</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              <li className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center rounded-full bg-primary/10 text-primary px-2 py-0.5 text-xs font-medium">React 19</span>
                <span>Latest React with concurrent features</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center rounded-full bg-primary/10 text-primary px-2 py-0.5 text-xs font-medium">TypeScript</span>
                <span>Full type safety</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center rounded-full bg-primary/10 text-primary px-2 py-0.5 text-xs font-medium">Vite</span>
                <span>Fast build tool and dev server</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center rounded-full bg-primary/10 text-primary px-2 py-0.5 text-xs font-medium">TailwindCSS v4</span>
                <span>Utility-first CSS with zero config</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center rounded-full bg-primary/10 text-primary px-2 py-0.5 text-xs font-medium">@base-ui/react</span>
                <span>Unstyled accessible components</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center rounded-full bg-primary/10 text-primary px-2 py-0.5 text-xs font-medium">React Compiler</span>
                <span>Automatic memoization</span>
              </li>
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}