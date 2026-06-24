import Head from 'next/head'
import AppLayout from '@/components/AppLayout'

export default function Home() {
  return (
    <>
      <Head>
        <title>Anonymous Voting System</title>
        <meta name="description" content="Privacy-Preserving Voting with ZK Proofs" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="/favicon.ico" />
      </Head>
      <AppLayout />
    </>
  )
}
