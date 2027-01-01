from unittest.mock import patch
from api.index import classify, ChatMessage

def test_messages():
    for msg,expected in [
        ('Could you please get us 20 bolts?', 'create_order'),
        ('What have I ordered?', 'list_orders'),
        ('Please approve SOX-DEMO-01', 'update_status'),
        ('Could you put SOX-DEMO-01 under review?', 'update_status'),
        ('Save a comment on SOX-123: Looks good','add_quality_note'),
        ('Where is SOX-1?', 'get_order'),
        ("Don't cancel SOX-1", 'unknown'),
        ('Cancel SOX-1 and SOX-2','unknown'),
        ('Has SOX-123 been accepted?', 'get_order'),
        ('I have 3 dogs','unknown')]:
        with patch('api.index.choose',side_effect=ImportError):
            result=classify(ChatMessage(message=msg))
            assert result['intent']==expected, (msg,result)
            if expected in ('create_order','update_status','add_quality_note'):
                assert result['confirm']
