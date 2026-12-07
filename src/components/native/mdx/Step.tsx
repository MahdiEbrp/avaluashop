type StepProps = Readonly<{
   number: React.ReactNode
   title: React.ReactNode
}>

export default function Step({ number, title }: StepProps) {
   return (
      <div className="step flex items-center py-4">
         <div className="flex h-8 w-8 items-center justify-center rounded-full border border-border pt-1 font-bold text-primary border-border">
            {number}
         </div>
         <h3 className="ml-3 font-bold tracking-normal">{title}</h3>
      </div>
   )
}
