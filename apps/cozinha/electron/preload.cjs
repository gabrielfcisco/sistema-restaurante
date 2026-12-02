const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('restaurante', {
  request: request => ipcRenderer.invoke('restaurante:api', request),
  painel: () => ipcRenderer.invoke('restaurante:painel')
});

contextBridge.exposeInMainWorld('instalacao', {
 ler: () => ipcRenderer.invoke('instalacao:ler'),
 salvar: value => ipcRenderer.invoke('instalacao:salvar', value),
 testar: value => ipcRenderer.invoke('instalacao:testar', value)
});
