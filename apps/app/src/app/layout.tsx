import './global.css';
import { Geist } from 'next/font/google';
import { DataProgress, ProgressBar } from '@/components/progress-bar';
import { QueryProvider } from '@/components/query-provider';
import { ThemeProvider } from '@/components/theme-provider';
import { TooltipProvider } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

const geist = Geist({ subsets: ['latin'], variable: '--font-sans' });

export const metadata = {
  title: { default: 'Zuko', template: '%s · Zuko' },
  description: 'Zuko',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={cn('font-sans', geist.variable)} suppressHydrationWarning>
      <body>
        <ThemeProvider>
          {/* Inside <body>: the progress provider injects a <style>, which React 19 rejects outside <html>. */}
          <ProgressBar>
            <QueryProvider>
              <TooltipProvider>
                <DataProgress />
                {children}
              </TooltipProvider>
            </QueryProvider>
          </ProgressBar>
        </ThemeProvider>
      </body>
    </html>
  );
}
