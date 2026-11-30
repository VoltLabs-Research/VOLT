// The origin other processes (the web app, notebook kernels, the daemon) reach this server at.
// Without SERVER_ENDPOINT or a SERVER_HOSTNAME, that is this machine on the port the server listens on.
export const resolveServerBaseUrl = (): string => {
    const configuredServerUrl = process.env.SERVER_ENDPOINT?.trim();
    if(configuredServerUrl) return configuredServerUrl.replace(/\/+$/g, '');

    const protocol = process.env.SERVER_SCHEMA?.trim() || 'http';
    const host = process.env.SERVER_HOSTNAME?.trim();
    if(host) return `${protocol}://${host}`;

    return `${protocol}://localhost:${process.env.PORT}`;
};
