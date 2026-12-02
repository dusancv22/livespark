import { useState } from 'react'
import { Search, X } from 'lucide-react'
import { Button } from '../ui/button'
import { Input } from '../ui/input'

interface QuickResponsesProps {
  onSelect: (response: string) => void
  onClose: () => void
}

const defaultQuickResponses = [
  {
    category: 'Greetings',
    responses: [
      'Hello! How can I help you today?',
      'Hi there! Thanks for reaching out.',
      'Good morning! What can I assist you with?',
      'Welcome! I\'m here to help.'
    ]
  },
  {
    category: 'Information',
    responses: [
      'Let me check that information for you.',
      'I\'d be happy to help you with that.',
      'That\'s a great question. Let me find out.',
      'I need to look into this further.'
    ]
  },
  {
    category: 'Follow-up',
    responses: [
      'Is there anything else I can help you with?',
      'Does that answer your question?',
      'Please let me know if you need any clarification.',
      'Feel free to reach out if you have more questions.'
    ]
  },
  {
    category: 'Closing',
    responses: [
      'Thank you for contacting us today!',
      'Have a great day!',
      'Thanks for your patience.',
      'It was great helping you today.'
    ]
  }
]

export function QuickResponses({ onSelect, onClose }: QuickResponsesProps) {
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>('all')

  const filteredResponses = defaultQuickResponses
    .map(category => ({
      ...category,
      responses: category.responses.filter(response =>
        response.toLowerCase().includes(searchTerm.toLowerCase())
      )
    }))
    .filter(category => 
      selectedCategory === 'all' || 
      category.category === selectedCategory ||
      category.responses.length > 0
    )

  const categories = ['all', ...defaultQuickResponses.map(c => c.category)]

  return (
    <div className="border rounded-lg bg-background p-4 shadow-lg">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-medium">Quick Responses</h3>
        <Button
          variant="ghost"
          size="sm"
          onClick={onClose}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      {/* Search */}
      <div className="relative mb-4">
        <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search responses..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="pl-8"
        />
      </div>

      {/* Category Filter */}
      <div className="flex gap-1 mb-4 overflow-x-auto">
        {categories.map(category => (
          <Button
            key={category}
            variant={selectedCategory === category ? 'default' : 'outline'}
            size="sm"
            onClick={() => setSelectedCategory(category)}
            className="whitespace-nowrap"
          >
            {category === 'all' ? 'All' : category}
          </Button>
        ))}
      </div>

      {/* Responses */}
      <div className="max-h-64 overflow-y-auto space-y-3">
        {filteredResponses.map((category) => (
          category.responses.length > 0 && (
            <div key={category.category}>
              {selectedCategory === 'all' && (
                <h4 className="font-medium text-sm text-muted-foreground mb-2">
                  {category.category}
                </h4>
              )}
              <div className="space-y-1">
                {category.responses.map((response, index) => (
                  <button
                    key={index}
                    onClick={() => onSelect(response)}
                    className="w-full text-left p-2 text-sm rounded-md hover:bg-accent transition-colors"
                  >
                    {response}
                  </button>
                ))}
              </div>
            </div>
          )
        ))}
      </div>

      {filteredResponses.every(c => c.responses.length === 0) && (
        <div className="text-center py-8 text-muted-foreground">
          <p>No responses found</p>
          <p className="text-xs mt-1">Try adjusting your search terms</p>
        </div>
      )}
    </div>
  )
}