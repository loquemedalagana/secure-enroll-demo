#!/usr/bin/env bash
# 클러스터를 만들고 Cilium을 설치한 뒤 앱 이미지를 싣고 워크로드를 올린다. 정책은 여기서 걸지 않는다.
# 사용: 저장소 루트에서 ./k8s/up.sh   (필요한 도구: docker, kind, kubectl, cilium)
set -euo pipefail
cd "$(dirname "$0")/.."

CLUSTER=enroll-lab
CILIUM_VERSION=1.20.1
# enroll-app의 이미지는 APP_COMMIT 커밋의 apps/web으로 빌드한다. APP_COMMIT 커밋의 apps/web은 API에 요청을 보내지 않는다.
# 지금 main의 apps/web은 로그인 요청에 포함된 아이디와 비밀번호를 API에 보낸다. kind 클러스터(enroll-lab)에는 API와 DB가 없다.
# API와 DB를 kind 클러스터(enroll-lab)에 올리면 APP_COMMIT을 지우고 다시 apps/web으로 빌드한다.
APP_COMMIT=a01429e61994aec923ce23725046d4ae87298330

# git archive로 APP_COMMIT 커밋의 apps/web을 임시 폴더에 꺼낸다.
# 빌드 컨텍스트는 꺼낸 앱 폴더다. 허용 목록(k8s/Dockerfile.dockerignore)은 Dockerfile 옆에서 읽힌다.
app_dir="$(mktemp -d)"
git archive "$APP_COMMIT" apps/web | tar -x -C "$app_dir"
docker build -f k8s/Dockerfile -t secure-enroll-demo:kind "$app_dir/apps/web"
kind create cluster --config k8s/kind-config.yaml
kind load docker-image secure-enroll-demo:kind --name "$CLUSTER"

# kube-proxy 없이 Cilium이 서비스 주소 변환까지 맡는다. Hubble은 차단 기록을 보기 위해 켠다.
cilium install --version "$CILIUM_VERSION" \
  --set kubeProxyReplacement=true \
  --set k8sServiceHost="$CLUSTER-control-plane" --set k8sServicePort=6443 \
  --set hubble.enabled=true
cilium status --wait

kubectl apply -f k8s/manifests/namespace.yaml
kubectl apply -f k8s/manifests/app.yaml -f k8s/manifests/clients.yaml
kubectl -n enroll rollout status deploy/enroll-app --timeout=180s
kubectl -n enroll wait --for=condition=Ready pod/gateway pod/bystander --timeout=180s
kubectl -n enroll-outside wait --for=condition=Ready pod/outsider --timeout=180s
kubectl get pods -n enroll -o wide
kubectl get pods -n enroll-outside -o wide
