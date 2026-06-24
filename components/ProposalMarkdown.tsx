import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeSanitize from 'rehype-sanitize'

/** Beautifully renders proposal markdown (GitHub-flavored, sanitized). */
export default function ProposalMarkdown({ content }: { content: string }) {
  if (!content.trim()) {
    return <p className="text-sm text-muted">No proposal document for this poll.</p>
  }
  return (
    <div className="prose prose-sm max-w-none dark:prose-invert prose-headings:font-semibold prose-a:text-primary prose-pre:bg-surface-2 prose-pre:text-foreground prose-code:text-primary prose-img:rounded-lg">
      <Markdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]}>
        {content}
      </Markdown>
    </div>
  )
}
