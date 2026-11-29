import {
   Avatar,
   AvatarFallback,
   AvatarImage,
} from '@/components/admin/ui/avatar'
import { Button } from '@/components/admin/ui/button'
import {
   DropdownMenu,
   DropdownMenuContent,
   DropdownMenuGroup,
   DropdownMenuItem,
   DropdownMenuLabel,
   DropdownMenuSeparator,
   DropdownMenuShortcut,
   DropdownMenuTrigger,
} from '@/components/admin/ui/dropdown-menu'
import { CreditCard, LogOut, PlusCircle, User } from 'lucide-react'
import { useTranslations } from 'next-intl'

export function UserNav() {
   const t = useTranslations('adminNav')

   return (
      <DropdownMenu>
         <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="relative h-8 w-8 rounded-full">
               <Avatar className="h-8 w-8">
                  <AvatarImage src="/avatars/01.png" alt={t('storeManager')} />
                  <AvatarFallback>{t('managerInitials')}</AvatarFallback>
               </Avatar>
            </Button>
         </DropdownMenuTrigger>
         <DropdownMenuContent className="w-56" align="end" forceMount>
            <DropdownMenuLabel className="font-normal">
               <div className="flex flex-col space-y-1">
                  <p className="text-sm font-medium leading-none">
                     {t('storeManager')}
                  </p>
                  <p className="text-xs leading-none text-muted-foreground">
                     admin@avaluashop.com
                  </p>
               </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
               <DropdownMenuItem>
                  <User className="me-2 h-4" />
                  <span>{t('profile')}</span>
                  <DropdownMenuShortcut>⇧⌘P</DropdownMenuShortcut>
               </DropdownMenuItem>
               <DropdownMenuItem>
                  <CreditCard className="me-2 h-4" />
                  <span>{t('billing')}</span>
                  <DropdownMenuShortcut>⌘B</DropdownMenuShortcut>
               </DropdownMenuItem>
               <DropdownMenuItem>
                  <PlusCircle className="me-2 h-4" />
                  <span>{t('newTeam')}</span>
               </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem>
               <LogOut className="me-2 h-4" />
               <span>{t('logout')}</span>
               <DropdownMenuShortcut>⇧⌘Q</DropdownMenuShortcut>
            </DropdownMenuItem>
         </DropdownMenuContent>
      </DropdownMenu>
   )
}
