import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import dataset from '../filings.json?raw'
import { App } from './app/App'
import { processDataset } from './domain/report'
import '@fontsource-variable/inter/wght.css'
import './styles.css'

const result = processDataset(dataset, 'bundled-demo')
createRoot(document.getElementById('root')!).render(
  <StrictMode><App result={result} /></StrictMode>,
)
