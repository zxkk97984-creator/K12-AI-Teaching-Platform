import { BackLink } from "../../shared/ui/BackLink";

type Props = {
  onClick: () => void;
};

export function CodeLabBackButton({ onClick }: Props) {
  return <BackLink className="codelab-back-button" label="返回上一页" onClick={onClick} />;
}
