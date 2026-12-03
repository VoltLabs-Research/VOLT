FROM quay.io/jupyter/scipy-notebook:latest

ENTRYPOINT []

USER root
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    && rm -rf /var/lib/apt/lists/*

USER ${NB_UID}

# The SDK of this checkout, which speaks to the server built with it; PyPI's may be older. The
# build gets it as the `voltsdk` context (packages/sdk/python).
COPY --from=voltsdk --chown=${NB_UID}:${NB_GID} . /tmp/voltsdk

# JupyterLab is the base image's, which its notebook package is pinned against.
RUN python -m pip install --no-cache-dir \
    minio==7.2.20 \
    pyarrow==24.0.0 \
    pandas==2.3.3 \
    vtk==9.6.2 \
    ovito==3.15.4 \
    ase==3.28.0 \
    pymatgen==2026.5.4 \
    MDAnalysis==2.10.0 \
    matminer==0.10.1 \
    /tmp/voltsdk \
    && rm -rf /tmp/voltsdk
