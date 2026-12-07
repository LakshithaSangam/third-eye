import { useNavigate } from 'react-router-dom'
import { Compass } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'

export default function NotFound() {
  const navigate = useNavigate()
  return (
    <div className="py-10">
      <EmptyState
        icon={<Compass className="h-5 w-5" />}
        title="Page not found"
        description="That page doesn't exist in Third Eye. Let's get you back to the home page."
        action={<Button size="sm" onClick={() => navigate('/home')}>Go to Home</Button>}
      />
    </div>
  )
}
