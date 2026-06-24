import { Html, Head, Main, NextScript } from 'next/document'
import { themeNoFlashScript } from '@/lib/theme'

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        {/* Apply the saved theme before paint to avoid a flash of the wrong theme. */}
        <script dangerouslySetInnerHTML={{ __html: themeNoFlashScript }} />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  )
}
