import dynamic from 'next/dynamic'

// The whole app reads browser storage and the address bar, so it renders in the browser only.
const App = dynamic(() => import('../src/App'), { ssr: false })
export default function Home() {
  return <App />
}
