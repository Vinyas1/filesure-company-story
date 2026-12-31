import { prepareImport, type ImportRequest } from './importDataset'

self.addEventListener('message', async (event: MessageEvent<ImportRequest>) => {
  self.postMessage(await prepareImport(event.data))
})
