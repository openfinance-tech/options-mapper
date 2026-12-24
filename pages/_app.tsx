import type { AppProps } from 'next/app'
import Head from 'next/head'
import '@fontsource-variable/geist'
import '@fontsource-variable/inter'
import '@fontsource-variable/source-serif-4'
import '../src/styles.css'

export default function MapperApp({ Component, pageProps }: AppProps) {
  return (
    <>
      <Head>
        <title>Options Mapper</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex" />
        <link rel="icon" href="https://openfinance.tech/home-v2/brand/vector/openfinance-mark-ink.svg" />
      </Head>
      <Component {...pageProps} />
    </>
  )
}
